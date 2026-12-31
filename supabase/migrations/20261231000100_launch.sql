-- Ready for the public: limits on what one account can store, ways to correct mistakes, and a list
-- of what is waiting for a professor.
--
-- History stays append-only. Correcting something adds an entry to the log; it never removes one.

-- ---------------------------------------------------------------------------
-- Limits. Nothing in a project can be deleted, so one account must not be able to fill the disk.
-- ---------------------------------------------------------------------------

create or replace function public.is_guest()
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((select u.is_anonymous or u.email_confirmed_at is null from auth.users u where u.id = auth.uid()), true);
$$;

-- What each person has added today, in bytes. Ten hours of typing is about 15 MB.
create table public.daily_use (
  user_id uuid not null references public.users (id) on delete cascade,
  day     date not null default current_date,
  bytes   bigint not null default 0,
  primary key (user_id, day)
);
alter table public.daily_use enable row level security;
revoke all on public.daily_use from anon, authenticated;

create or replace function public.spend(p_bytes bigint)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_total bigint;
begin
  if auth.uid() is null then return; end if; -- the server itself
  insert into public.daily_use as d (user_id, bytes) values (auth.uid(), p_bytes)
  on conflict (user_id, day) do update set bytes = d.bytes + excluded.bytes
  returning bytes into v_total;
  if v_total > (case when public.is_guest() then 10000000 else 100000000 end) then
    raise exception 'you have reached today''s limit, carry on tomorrow' using errcode = 'check_violation';
  end if;
end;
$$;

-- Everything a person does is logged, so counting here covers every kind of action.
create or replace function public.log_activity(
  p_project_id uuid, p_event_type text, p_entity_type text, p_entity_id text,
  p_payload jsonb default '{}'::jsonb
)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare
  v_id bigint;
begin
  perform public.spend(500 + octet_length(coalesce(p_payload, '{}'::jsonb)::text));
  insert into public.activity_log (project_id, actor_id, event_type, entity_type, entity_id, payload, prev_hash, hash)
  values (p_project_id, auth.uid(), p_event_type, p_entity_type, p_entity_id, coalesce(p_payload, '{}'::jsonb), '', '')
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.spend_on_steps()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform public.spend((select coalesce(sum(250 + octet_length(step::text)), 0) from added));
  return null;
end;
$$;
create trigger section_steps_spend after insert on public.section_steps
  referencing new table as added for each statement execute function public.spend_on_steps();

create or replace function public.spend_on_version()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform public.spend(octet_length(new.content::text) + octet_length(new.diff::text));
  return null;
end;
$$;
create trigger section_versions_spend after insert on public.section_versions
  for each row execute function public.spend_on_version();

create or replace function public.limit_projects()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('projects:' || new.created_by::text, 0)); -- count, then add
  if (select count(*) from public.projects where created_by = new.created_by) >= (case when public.is_guest() then 5 else 100 end) then
    raise exception 'you have reached the most projects one account can create' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger projects_limit before insert on public.projects
  for each row when (new.created_by is not null) execute function public.limit_projects();

create or replace function public.limit_invites()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('invites:' || new.created_by::text, 0));
  if (select count(*) from public.invites where created_by = new.created_by and created_at > now() - interval '1 day')
     >= (case when public.is_guest() then 5 else 50 end) then
    raise exception 'you have sent the most invites allowed in a day' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger invites_limit before insert on public.invites
  for each row execute function public.limit_invites();

-- PDFs: only people who have confirmed an email address, up to 100 files and 250 MB each.
create or replace function public.may_add_file(p_name text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.is_project_member(public.source_file_project_id(p_name)) and not public.is_guest()
    and (select count(*) < 100 and coalesce(sum((o.metadata ->> 'size')::bigint), 0) < 250000000
         from storage.objects o where o.bucket_id = 'sources' and o.owner_id = auth.uid()::text);
$$;
drop policy source_files_add on storage.objects;
create policy source_files_add on storage.objects for insert to authenticated
  with check (bucket_id = 'sources' and public.may_add_file(name));

-- A document from a browser, before anything walks through it: a small but deeply nested one takes
-- minutes. Fifteen lists inside each other still fit.
create or replace function public.check_document(p_steps jsonb, p_content jsonb)
returns void language plpgsql immutable set search_path = ''
as $$
begin
  if octet_length(p_content::text) > 2000000 or octet_length(p_steps::text) > 2000000
     or jsonb_path_exists(p_content, 'strict $.**{60}') or jsonb_path_exists(p_steps, 'strict $.**{70}') then
    raise exception 'that edit is not valid or is too large' using errcode = 'check_violation';
  end if;
end;
$$;

-- The four functions that take a document keep their code, behind a check.
alter function public.save_section_steps(uuid, integer, text, jsonb, jsonb) rename to save_section_steps_checked;
alter function public.open_comment_thread(uuid, uuid, integer, text, jsonb, jsonb, text) rename to open_comment_thread_checked;
alter function public.decide_ai_suggestion(uuid, public.suggestion_decision, text, integer, text, jsonb, jsonb) rename to decide_ai_suggestion_checked;
alter function public.restore_section_version(uuid, integer, text, jsonb, jsonb) rename to restore_section_version_checked;

create function public.save_section_steps(p_section_id uuid, p_base_version integer, p_client_id text, p_steps jsonb, p_content jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$ begin
  perform public.check_document(p_steps, p_content);
  return public.save_section_steps_checked(p_section_id, p_base_version, p_client_id, p_steps, p_content);
end $$;

create function public.open_comment_thread(p_thread_id uuid, p_section_id uuid, p_base_version integer, p_client_id text, p_steps jsonb, p_content jsonb, p_body text)
returns jsonb language plpgsql security definer set search_path = ''
as $$ begin
  perform public.check_document(p_steps, p_content);
  return public.open_comment_thread_checked(p_thread_id, p_section_id, p_base_version, p_client_id, p_steps, p_content, p_body);
end $$;

create function public.decide_ai_suggestion(p_suggestion_id uuid, p_decision public.suggestion_decision, p_note text,
  p_base_version integer default null, p_client_id text default null, p_steps jsonb default null, p_content jsonb default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$ begin
  perform public.check_document(p_steps, p_content);
  return public.decide_ai_suggestion_checked(p_suggestion_id, p_decision, p_note, p_base_version, p_client_id, p_steps, p_content);
end $$;

create function public.restore_section_version(p_version_id uuid, p_base_version integer, p_client_id text, p_steps jsonb, p_content jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$ begin
  perform public.check_document(p_steps, p_content);
  return public.restore_section_version_checked(p_version_id, p_base_version, p_client_id, p_steps, p_content);
end $$;

-- ---------------------------------------------------------------------------
-- Correcting mistakes
-- ---------------------------------------------------------------------------

alter table public.invites add column cancelled_at timestamptz;

create or replace function public.cancel_invite(p_invite_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_invite public.invites;
begin
  select * into v_invite from public.invites where id = p_invite_id for update;
  if not found or not public.has_project_role(v_invite.project_id, 'professor') then
    raise exception 'invite not found' using errcode = 'insufficient_privilege';
  end if;
  if v_invite.accepted_at is not null then
    raise exception 'invite has already been used' using errcode = 'check_violation';
  end if;
  if v_invite.cancelled_at is not null then return; end if;
  -- An expired invite is refused everywhere already, so cancelling also ends it now.
  update public.invites set cancelled_at = now(), expires_at = least(expires_at, now()) where id = p_invite_id;
  perform public.log_activity(v_invite.project_id, 'invite.cancelled', 'invite', p_invite_id::text, jsonb_build_object('email', v_invite.email));
end;
$$;

alter table public.sources
  add column withdrawn_at timestamptz,
  add column withdrawn_by uuid references public.users (id),
  add constraint sources_withdrawn check ((withdrawn_at is null) = (withdrawn_by is null));

-- Any change to a source needs a new review: an approval covers the details the professor saw.
create or replace function public.edit_source(p_source_id uuid, p_title text, p_authors text, p_year integer, p_link text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_source public.sources;
  v_title text := public.trim_text(p_title);
  v_authors text := public.trim_text(p_authors);
  v_link text := nullif(public.trim_text(p_link), '');
begin
  select * into v_source from public.sources where id = p_source_id for update;
  if not found or not public.is_project_member(v_source.project_id) then
    raise exception 'source not found' using errcode = 'insufficient_privilege';
  end if;
  if v_source.withdrawn_at is not null then
    raise exception 'put this source back before changing it' using errcode = 'check_violation';
  end if;
  if char_length(v_title) not between 1 and 500 then
    raise exception 'a source title must be 1 to 500 characters' using errcode = 'check_violation';
  end if;
  if v_source.kind = 'doi' and coalesce(v_link, '') !~ '^https://doi\.org/10\.[0-9]{4,9}/\S+$' then
    raise exception 'that DOI is not valid' using errcode = 'check_violation';
  end if;
  if (v_title, v_authors, p_year, v_link) is not distinct from (v_source.title, v_source.authors, v_source.year, v_source.link) then return; end if;

  update public.sources
  set title = v_title, authors = v_authors, year = p_year, link = v_link,
      status = 'pending', review_note = '', reviewed_by = null, reviewed_at = null
  where id = p_source_id;
  perform public.log_activity(v_source.project_id, 'source.edited', 'source', p_source_id::text, jsonb_build_object(
    'from', jsonb_build_object('title', v_source.title, 'authors', v_source.authors, 'year', v_source.year, 'link', v_source.link, 'status', v_source.status),
    'to', jsonb_build_object('title', v_title, 'authors', v_authors, 'year', p_year, 'link', v_link)));
  perform public.broadcast_project(v_source.project_id, 'sources', jsonb_build_object('source_id', p_source_id));
end;
$$;

-- A withdrawn source stays in the record, but not in the reference list. It can be put back.
create or replace function public.withdraw_source(p_source_id uuid, p_withdrawn boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_source public.sources;
begin
  select * into v_source from public.sources where id = p_source_id for update;
  if not found or not public.is_project_member(v_source.project_id) then
    raise exception 'source not found' using errcode = 'insufficient_privilege';
  end if;
  if p_withdrawn is null or p_withdrawn = (v_source.withdrawn_at is not null) then return; end if;
  update public.sources
  set withdrawn_at = case when p_withdrawn then now() end, withdrawn_by = case when p_withdrawn then auth.uid() end
  where id = p_source_id;
  perform public.log_activity(v_source.project_id, case when p_withdrawn then 'source.withdrawn' else 'source.put_back' end,
    'source', p_source_id::text, jsonb_build_object('title', v_source.title, 'status', v_source.status));
  perform public.broadcast_project(v_source.project_id, 'sources', jsonb_build_object('source_id', p_source_id));
end;
$$;

create or replace function public.rename_section(p_section_id uuid, p_title text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_section public.sections;
  v_title text := public.trim_text(p_title);
begin
  select * into v_section from public.sections where id = p_section_id for update;
  if not found or not public.is_project_member(v_section.project_id) then
    raise exception 'section not found' using errcode = 'insufficient_privilege';
  end if;
  if char_length(v_title) not between 1 and 120 then
    raise exception 'a section title must be 1 to 120 characters' using errcode = 'check_violation';
  end if;
  if v_title = v_section.title then return; end if;
  update public.sections set title = v_title where id = p_section_id;
  perform public.log_activity(v_section.project_id, 'section.renamed', 'section', p_section_id::text,
    jsonb_build_object('from', v_section.title, 'to', v_title));
  perform public.broadcast_project(v_section.project_id, 'sections', jsonb_build_object('section_id', p_section_id));
end;
$$;

-- Only a section nobody has ever written in: there is no history to lose.
create or replace function public.remove_section(p_section_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_section public.sections;
begin
  select * into v_section from public.sections where id = p_section_id;
  if not found or not public.is_project_member(v_section.project_id) then
    raise exception 'section not found' using errcode = 'insufficient_privilege';
  end if;
  -- The same locks, in the same order, as move_section().
  perform 1 from public.projects where id = v_section.project_id for no key update;
  perform 1 from public.sections where project_id = v_section.project_id order by id for update;
  select * into v_section from public.sections where id = p_section_id;
  if not found then return; end if; -- removed while waiting
  if v_section.version > 0 or v_section.status <> 'not_started' then
    raise exception 'only a section that has never been written in can be removed' using errcode = 'check_violation';
  end if;
  delete from public.sections where id = p_section_id;
  update public.sections set position = position - 1 where project_id = v_section.project_id and position > v_section.position;
  perform public.log_activity(v_section.project_id, 'section.removed', 'section', p_section_id::text,
    jsonb_build_object('title', v_section.title, 'position', v_section.position));
  perform public.broadcast_project(v_section.project_id, 'sections', jsonb_build_object('section_id', p_section_id));
end;
$$;

-- ---------------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------------

-- A name is printed on the paper and beside everything its owner did, so a change is recorded in
-- each of their projects.
create or replace function public.on_rename()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_project uuid;
begin
  if coalesce(current_setting('app.erasing', true), '') = 'yes' then return null; end if;
  for v_project in select project_id from public.project_members where user_id = new.id order by project_id loop
    perform public.log_activity(v_project, 'member.renamed', 'user', new.id::text,
      jsonb_build_object('from', old.display_name, 'to', new.display_name));
    perform public.broadcast_project(v_project, 'members', '{}');
  end loop;
  return null;
end;
$$;
create trigger users_on_rename after update of display_name on public.users
  for each row when (old.display_name is distinct from new.display_name) execute function public.on_rename();

create or replace function public.set_display_name(p_name text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_name text := regexp_replace(public.trim_text(p_name), '[[:cntrl:]]', '', 'g');
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = 'insufficient_privilege'; end if;
  if char_length(v_name) not between 1 and 120 then
    raise exception 'a name must be 1 to 120 characters' using errcode = 'check_violation';
  end if;
  update public.users set display_name = v_name where id = auth.uid();
end;
$$;
revoke update on public.users from authenticated; -- only through the function above
revoke update (display_name) on public.users from authenticated;

create or replace function public.on_member_joined()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform public.broadcast_project(new.project_id, 'members', '{}');
  return null;
end;
$$;
create trigger project_members_joined after insert on public.project_members
  for each row execute function public.on_member_joined();

-- For the site's owner, in the SQL editor, when someone asks to be forgotten:
--   select public.erase_person('<their user id>');
-- Removes their name, address and sign-in. What they wrote stays, under "Former member". Addresses
-- of invites also appear in the activity log, which can't be changed without breaking its chain.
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
  update public.users set display_name = 'Former member', email = null where id = p_user_id;
  perform set_config('app.erasing', '', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- What is waiting for the caller to decide, across the projects they supervise
-- ---------------------------------------------------------------------------

create or replace function public.waiting_for_me()
returns table (project_id uuid, section_id uuid, kind text, waiting integer)
language sql stable security definer set search_path = ''
as $$
  with mine as (select m.project_id from public.project_members m where m.user_id = auth.uid() and m.role = 'professor')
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

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------

revoke execute on function public.is_guest(), public.spend(bigint), public.log_activity(uuid, text, text, text, jsonb),
  public.spend_on_steps(), public.spend_on_version(), public.limit_projects(), public.limit_invites(),
  public.may_add_file(text), public.check_document(jsonb, jsonb),
  public.save_section_steps_checked(uuid, integer, text, jsonb, jsonb),
  public.open_comment_thread_checked(uuid, uuid, integer, text, jsonb, jsonb, text),
  public.decide_ai_suggestion_checked(uuid, public.suggestion_decision, text, integer, text, jsonb, jsonb),
  public.restore_section_version_checked(uuid, integer, text, jsonb, jsonb),
  public.save_section_steps(uuid, integer, text, jsonb, jsonb),
  public.open_comment_thread(uuid, uuid, integer, text, jsonb, jsonb, text),
  public.decide_ai_suggestion(uuid, public.suggestion_decision, text, integer, text, jsonb, jsonb),
  public.restore_section_version(uuid, integer, text, jsonb, jsonb),
  public.cancel_invite(uuid), public.edit_source(uuid, text, text, integer, text), public.withdraw_source(uuid, boolean),
  public.rename_section(uuid, text), public.remove_section(uuid),
  public.on_rename(), public.set_display_name(text), public.on_member_joined(), public.erase_person(uuid), public.waiting_for_me()
  from public, anon, authenticated;

grant execute on function public.may_add_file(text), -- used by a policy
  public.save_section_steps(uuid, integer, text, jsonb, jsonb),
  public.open_comment_thread(uuid, uuid, integer, text, jsonb, jsonb, text),
  public.decide_ai_suggestion(uuid, public.suggestion_decision, text, integer, text, jsonb, jsonb),
  public.restore_section_version(uuid, integer, text, jsonb, jsonb),
  public.cancel_invite(uuid), public.edit_source(uuid, text, text, integer, text), public.withdraw_source(uuid, boolean),
  public.rename_section(uuid, text), public.remove_section(uuid),
  public.set_display_name(text), public.waiting_for_me()
  to authenticated;
