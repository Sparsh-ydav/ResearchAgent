-- Profiles, deleting and restoring projects, leaving a project, closing an account, word goals.
--
-- Deleting a project hides it from everyone. Its record stays whole, and its professor can restore
-- it. Only a project nobody else has ever worked in can be removed for good: anything more would let
-- one person destroy another's work, and the evidence for it.

-- ---------------------------------------------------------------------------
-- Profiles. Readable by the person and the people they work with, like the name (users_select).
-- ---------------------------------------------------------------------------

alter table public.users
  add column affiliation text not null default '' check (char_length(affiliation) <= 160),
  add column field       text not null default '' check (char_length(field) <= 160),
  add column bio         text not null default '' check (char_length(bio) <= 1000),
  add column website     text not null default '' check (website = '' or (char_length(website) <= 300 and website ~* '^https?://[^\s/]+\S*$')),
  add column orcid       text not null default '' check (orcid ~ '^(\d{4}-\d{4}-\d{4}-\d{3}[\dX])?$');

create or replace function public.update_profile(p_name text, p_affiliation text, p_field text, p_bio text, p_website text, p_orcid text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform public.set_display_name(p_name); -- checks who is asking, and logs a new name
  if char_length(coalesce(p_affiliation, '')) > 160 or char_length(coalesce(p_field, '')) > 160 or char_length(coalesce(p_bio, '')) > 1000 then
    raise exception 'that profile text is too long' using errcode = 'check_violation';
  end if;
  update public.users
  set affiliation = public.trim_text(coalesce(p_affiliation, '')), field = public.trim_text(coalesce(p_field, '')),
      bio = public.trim_text(coalesce(p_bio, '')), website = public.trim_text(coalesce(p_website, '')), orcid = public.trim_text(coalesce(p_orcid, ''))
  where id = auth.uid();
end;
$$;

-- ---------------------------------------------------------------------------
-- Deleted projects. Every policy and function asks one of these two whether someone belongs to a
-- project, so a deleted one disappears everywhere at once.
-- ---------------------------------------------------------------------------

alter table public.projects
  add column deleted_at timestamptz,
  add column deleted_by uuid references public.users (id),
  add constraint projects_deleted check ((deleted_at is null) = (deleted_by is null));

create or replace function public.is_project_member(p_project_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.project_members m join public.projects p on p.id = m.project_id
    where m.project_id = p_project_id and m.user_id = auth.uid() and p.deleted_at is null
  );
$$;

create or replace function public.has_project_role(p_project_id uuid, p_role public.member_role)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.project_members m join public.projects p on p.id = m.project_id
    where m.project_id = p_project_id and m.user_id = auth.uid() and m.role = p_role and p.deleted_at is null
  );
$$;

-- Someone who has left still has their name beside what they did.
create index activity_log_actor_idx on public.activity_log (actor_id, project_id);
create or replace function public.shares_project_with(p_user_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.project_members mine join public.projects p on p.id = mine.project_id and p.deleted_at is null
    where mine.user_id = auth.uid()
      and (exists (select 1 from public.project_members theirs where theirs.project_id = mine.project_id and theirs.user_id = p_user_id)
           or exists (select 1 from public.activity_log a where a.project_id = mine.project_id and a.actor_id = p_user_id))
  );
$$;

create or replace function public.unread_comments()
returns table (project_id uuid, section_id uuid, thread_id uuid, unread integer)
language sql stable security definer set search_path = ''
as $$
  select t.project_id, t.section_id, t.id, count(*)::integer
  from public.project_members m
  join public.projects p on p.id = m.project_id and p.deleted_at is null
  join public.comment_threads t on t.project_id = m.project_id
  join public.comments c on c.thread_id = t.id and c.author_id <> m.user_id
  left join public.comment_reads r on r.thread_id = t.id and r.user_id = m.user_id
  where m.user_id = auth.uid() and (r.read_at is null or c.created_at > r.read_at)
  group by t.project_id, t.section_id, t.id;
$$;

create or replace function public.waiting_for_me()
returns table (project_id uuid, section_id uuid, kind text, waiting integer)
language sql stable security definer set search_path = ''
as $$
  with mine as (select m.project_id from public.project_members m join public.projects p on p.id = m.project_id and p.deleted_at is null
                where m.user_id = auth.uid() and m.role = 'professor')
  select s.project_id, s.section_id, 'suggestion', count(*)::integer
  from public.ai_suggestions s join mine using (project_id)
  where not exists (select 1 from public.ai_suggestion_decisions d where d.suggestion_id = s.id)
  group by 1, 2
  union all
  select s.project_id, s.id, 'section', 1 from public.sections s join mine using (project_id) where s.status = 'ready_for_review'
  union all
  select s.project_id, null, 'source', count(*)::integer from public.sources s join mine using (project_id)
  where s.status = 'pending' and s.withdrawn_at is null group by 1;
$$;

create or replace function public.delete_project(p_project_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_title text;
begin
  if not public.has_project_role(p_project_id, 'professor') then
    raise exception 'only a professor on this project can delete it' using errcode = 'insufficient_privilege';
  end if;
  update public.projects set deleted_at = now(), deleted_by = auth.uid()
  where id = p_project_id and deleted_at is null returning title into v_title;
  if not found then return; end if; -- someone else was faster
  -- Links that haven't been used stop working for good.
  update public.invites set cancelled_at = now(), expires_at = least(expires_at, now())
  where project_id = p_project_id and accepted_at is null and cancelled_at is null;
  perform public.log_activity(p_project_id, 'project.deleted', 'project', p_project_id::text, jsonb_build_object('title', v_title));
  perform public.broadcast_project(p_project_id, 'project', jsonb_build_object('deleted', true));
end;
$$;

create or replace function public.restore_project(p_project_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_title text;
begin
  if not exists (select 1 from public.project_members where project_id = p_project_id and user_id = auth.uid() and role = 'professor') then
    raise exception 'only a professor on this project can restore it' using errcode = 'insufficient_privilege';
  end if;
  update public.projects set deleted_at = null, deleted_by = null
  where id = p_project_id and deleted_at is not null returning title into v_title;
  if not found then return; end if;
  perform public.log_activity(p_project_id, 'project.restored', 'project', p_project_id::text, jsonb_build_object('title', v_title));
end;
$$;

-- Nobody but the caller is, or was ever, part of it.
create or replace function public.only_mine(p_project_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.project_members where project_id = p_project_id and user_id = auth.uid() and role = 'professor')
    and not exists (select 1 from public.project_members where project_id = p_project_id and user_id <> auth.uid())
    and not exists (select 1 from public.activity_log where project_id = p_project_id and actor_id <> auth.uid());
$$;

create or replace function public.deleted_projects()
returns table (project_id uuid, title text, role public.member_role, deleted_at timestamptz, deleted_by_name text, removable boolean)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.title, m.role, p.deleted_at, coalesce(nullif(u.display_name, ''), u.email, 'Guest'), public.only_mine(p.id)
  from public.project_members m
  join public.projects p on p.id = m.project_id and p.deleted_at is not null
  join public.users u on u.id = p.deleted_by
  where m.user_id = auth.uid()
  order by p.deleted_at desc;
$$;

-- History can't be deleted, except by remove_project() below, which names the project it is removing.
create or replace function public.prevent_mutation()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and tg_level = 'ROW' and to_jsonb(old) ->> 'project_id' = current_setting('app.removing_project', true) then
    return old;
  end if;
  raise exception '% on %.% is not allowed: this table is append-only',
    tg_op, tg_table_schema, tg_table_name
    using errcode = 'insufficient_privilege';
end;
$$;

-- Removes a deleted project for good. Returns the files that belonged to it, for the server to delete.
create or replace function public.remove_project(p_project_id uuid)
returns text[] language plpgsql security definer set search_path = ''
as $$
declare
  v_files text[];
begin
  perform 1 from public.projects where id = p_project_id and deleted_at is not null for update;
  if not found or not public.only_mine(p_project_id) then
    raise exception 'only a deleted project that nobody else has worked in can be removed for good' using errcode = 'insufficient_privilege';
  end if;
  select coalesce(array_agg(file_path), '{}') into v_files from public.sources where project_id = p_project_id and file_path is not null;

  perform set_config('app.removing_project', p_project_id::text, true);
  delete from public.ai_suggestion_decisions where project_id = p_project_id;
  delete from public.ai_suggestions where project_id = p_project_id;
  delete from public.ai_requests where project_id = p_project_id;
  delete from public.comment_reads where thread_id in (select id from public.comment_threads where project_id = p_project_id);
  delete from public.comments where project_id = p_project_id;
  delete from public.comment_threads where project_id = p_project_id;
  delete from public.section_versions where project_id = p_project_id;
  delete from public.section_steps where project_id = p_project_id;
  delete from public.sections where project_id = p_project_id;
  delete from public.sources where project_id = p_project_id;
  delete from public.invites where project_id = p_project_id;
  delete from public.activity_log where project_id = p_project_id;
  delete from public.project_members where project_id = p_project_id;
  delete from public.projects where id = p_project_id;
  perform set_config('app.removing_project', '', true);
  return v_files;
end;
$$;

-- ---------------------------------------------------------------------------
-- Leaving a project. What someone did stays in its record, under their name.
-- ---------------------------------------------------------------------------

create or replace function public.remove_member(p_project_id uuid, p_user_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_role public.member_role;
  v_self boolean := p_user_id = auth.uid();
begin
  if not public.is_project_member(p_project_id) then
    raise exception 'project not found' using errcode = 'insufficient_privilege';
  end if;
  if not v_self and not public.has_project_role(p_project_id, 'professor') then
    raise exception 'only a professor can remove someone' using errcode = 'insufficient_privilege';
  end if;
  select role into v_role from public.project_members where project_id = p_project_id and user_id = p_user_id for update;
  if not found then return; end if;
  if v_role = 'professor' then
    raise exception 'a project needs its professor: delete the project instead' using errcode = 'check_violation';
  end if;
  delete from public.project_members where project_id = p_project_id and user_id = p_user_id;
  perform public.log_activity(p_project_id, case when v_self then 'member.left' else 'member.removed' end, 'user', p_user_id::text,
    (select jsonb_build_object('name', coalesce(nullif(u.display_name, ''), u.email, 'Guest'), 'role', v_role) from public.users u where u.id = p_user_id));
  perform public.broadcast_project(p_project_id, 'members', '{}');
end;
$$;

-- ---------------------------------------------------------------------------
-- Closing an account
-- ---------------------------------------------------------------------------

create or replace function public.erase_person(p_user_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform set_config('app.erasing', 'yes', true);
  update public.invites set email = 'removed-' || id::text || '@invalid.example'
  where email = (select u.email from public.users u where u.id = p_user_id);
  update auth.users set email = null, encrypted_password = null, raw_user_meta_data = '{}'::jsonb where id = p_user_id;
  delete from auth.identities where user_id = p_user_id;
  delete from auth.sessions where user_id = p_user_id;
  update public.users
  set display_name = 'Former member', email = null, affiliation = '', field = '', bio = '', website = '', orcid = ''
  where id = p_user_id;
  perform set_config('app.erasing', '', true);
end;
$$;

-- Projects nobody else has worked in go with the account. Returns their files, for the server to delete.
create or replace function public.close_my_account()
returns text[] language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_project uuid;
  v_files text[] := '{}';
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = 'insufficient_privilege'; end if;
  if exists (select 1 from public.project_members m join public.projects p on p.id = m.project_id and p.deleted_at is null
             where m.user_id = v_uid and m.role = 'professor' and not public.only_mine(p.id)) then
    raise exception 'you supervise a project that others have worked in: delete it first' using errcode = 'check_violation';
  end if;
  for v_project in select m.project_id from public.project_members m where m.user_id = v_uid order by m.project_id loop
    if public.only_mine(v_project) then
      update public.projects set deleted_at = coalesce(deleted_at, now()), deleted_by = coalesce(deleted_by, v_uid) where id = v_project;
      v_files := v_files || public.remove_project(v_project);
    elsif public.has_project_role(v_project, 'student') then
      perform public.remove_member(v_project, v_uid);
    end if;
  end loop;
  perform public.erase_person(v_uid);
  return v_files;
end;
$$;

-- ---------------------------------------------------------------------------
-- What a profile shows: the work someone did in projects the reader is on too. For yourself, all of it.
-- ---------------------------------------------------------------------------

create index section_steps_author_idx on public.section_steps (author_id, project_id, created_at);

create or replace function public.profile_of(p_user_id uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  with shared as (
    select p.id, p.title, mine.role as my_role,
           (select theirs.role from public.project_members theirs where theirs.project_id = p.id and theirs.user_id = p_user_id) as role
    from public.project_members mine join public.projects p on p.id = mine.project_id and p.deleted_at is null
    where mine.user_id = auth.uid()
  ), acts as (
    select a.event_type, (a.created_at at time zone 'UTC')::date as day from public.activity_log a
    where a.actor_id = p_user_id and a.project_id in (select id from shared)
  ), days as (
    select day, sum(n)::integer as n from (
      select (s.created_at at time zone 'UTC')::date as day, count(*) as n from public.section_steps s
      where s.author_id = p_user_id and s.project_id in (select id from shared) and s.created_at > now() - interval '371 days' group by 1
      union all
      select day, count(*) from acts where event_type not in ('section.edited', 'version.saved') and day > current_date - 371 group by 1
    ) x group by day
  )
  select case when p_user_id = auth.uid() or public.shares_project_with(p_user_id) then jsonb_build_object(
    'projects', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'role', role) order by title), '[]') from shared where role is not null),
    'days', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'n', n) order by day), '[]') from days),
    'edits', (select count(*) from public.section_steps s where s.author_id = p_user_id and s.project_id in (select id from shared)),
    'comments', (select count(*) from acts where event_type in ('comment.thread_opened', 'comment.replied')),
    'sources', (select count(*) from acts where event_type = 'source.added'),
    'reviews', (select count(*) from acts where event_type in ('source.reviewed', 'suggestion.approved', 'suggestion.rejected'))
  ) end;
$$;

-- ---------------------------------------------------------------------------
-- A word goal per section
-- ---------------------------------------------------------------------------

alter table public.sections add column word_goal integer check (word_goal between 1 and 100000);

create or replace function public.set_word_goal(p_section_id uuid, p_goal integer)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_section public.sections;
begin
  select * into v_section from public.sections where id = p_section_id for update;
  if not found or not public.is_project_member(v_section.project_id) then
    raise exception 'section not found' using errcode = 'insufficient_privilege';
  end if;
  if p_goal not between 1 and 100000 then
    raise exception 'a word goal must be 1 to 100,000 words' using errcode = 'check_violation';
  end if;
  if p_goal is not distinct from v_section.word_goal then return; end if;
  update public.sections set word_goal = p_goal where id = p_section_id;
  perform public.log_activity(v_section.project_id, 'section.goal_set', 'section', p_section_id::text,
    jsonb_build_object('title', v_section.title, 'from', v_section.word_goal, 'to', p_goal));
  perform public.broadcast_project(v_section.project_id, 'sections', jsonb_build_object('section_id', p_section_id));
end;
$$;

-- ---------------------------------------------------------------------------
-- The viva package also names people who have left the project.
-- ---------------------------------------------------------------------------

create or replace function public.project_people(p_project_id uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(person order by person ->> 'joined_at'), '[]') from (
    select jsonb_build_object('id', u.id, 'name', u.display_name, 'email', u.email, 'role', m.role, 'joined_at', m.joined_at) as person
    from public.project_members m join public.users u on u.id = m.user_id where m.project_id = p_project_id
    union all
    select jsonb_build_object('id', u.id, 'name', u.display_name, 'email', u.email, 'role', 'student', 'joined_at', j.joined_at, 'left_at', j.left_at)
    from (select a.entity_id::uuid as user_id, min(a.created_at) filter (where a.event_type = 'member.joined') as joined_at,
                 max(a.created_at) filter (where a.event_type in ('member.left', 'member.removed')) as left_at
          from public.activity_log a where a.project_id = p_project_id and a.event_type in ('member.joined', 'member.left', 'member.removed') group by 1) j
    join public.users u on u.id = j.user_id
    where j.left_at is not null and not exists (select 1 from public.project_members m where m.project_id = p_project_id and m.user_id = j.user_id)
  ) everyone;
$$;

alter function public.generate_viva_package(uuid) rename to generate_viva_package_checked;
create function public.generate_viva_package(p_project_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$ begin
  return public.generate_viva_package_checked(p_project_id) || jsonb_build_object('people', public.project_people(p_project_id));
end $$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------

revoke execute on function public.update_profile(text, text, text, text, text, text), public.delete_project(uuid), public.restore_project(uuid),
  public.only_mine(uuid), public.deleted_projects(), public.remove_project(uuid), public.remove_member(uuid, uuid), public.close_my_account(),
  public.profile_of(uuid), public.set_word_goal(uuid, integer), public.project_people(uuid),
  public.generate_viva_package_checked(uuid), public.generate_viva_package(uuid)
  from public, anon, authenticated;
grant execute on function public.update_profile(text, text, text, text, text, text), public.delete_project(uuid), public.restore_project(uuid),
  public.deleted_projects(), public.remove_project(uuid), public.remove_member(uuid, uuid), public.close_my_account(),
  public.profile_of(uuid), public.set_word_goal(uuid, integer), public.generate_viva_package(uuid)
  to authenticated;
