-- Feature 1: users, projects, membership, invites, and the tamper-evident activity log.
--
-- Conventions used throughout the schema:
--   * Clients never write to integrity tables directly. Writes go through SECURITY DEFINER
--     functions that check the caller's role and append to activity_log in the same transaction.
--   * Append-only tables are protected three ways: no UPDATE/DELETE RLS policy, revoked table
--     privileges, and a trigger that raises on UPDATE/DELETE/TRUNCATE (which also stops the
--     service role and table owners from editing history by accident).

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------

create type public.member_role as enum ('professor', 'student');

create type public.citation_style as enum ('apa', 'mla', 'chicago', 'harvard', 'ieee', 'vancouver');

-- ---------------------------------------------------------------------------
-- Shared trigger helpers
-- ---------------------------------------------------------------------------

create or replace function public.prevent_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception '% on %.% is not allowed: this table is append-only',
    tg_op, tg_table_schema, tg_table_name
    using errcode = 'insufficient_privilege';
end;
$$;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- users: public profile mirror of auth.users
-- ---------------------------------------------------------------------------

create table public.users (
  id           uuid primary key references auth.users (id) on delete cascade,
  email        text not null unique,
  display_name text not null default '' check (char_length(display_name) <= 120),
  created_at   timestamptz not null default now()
);

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.users (id, email, display_name)
  values (
    new.id,
    lower(new.email),
    coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1))
  )
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert or update of email on auth.users
  for each row execute function public.handle_new_auth_user();

-- ---------------------------------------------------------------------------
-- projects and membership
-- ---------------------------------------------------------------------------

create table public.projects (
  id             uuid primary key default gen_random_uuid(),
  title          text not null check (char_length(btrim(title)) between 1 and 200),
  description    text not null default '' check (char_length(description) <= 5000),
  deadline       date,
  citation_style public.citation_style not null default 'apa',
  created_by     uuid not null references public.users (id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create trigger projects_touch_updated_at
  before update on public.projects
  for each row execute function public.touch_updated_at();

create table public.project_members (
  project_id uuid not null references public.projects (id) on delete restrict,
  user_id    uuid not null references public.users (id) on delete restrict,
  role       public.member_role not null,
  joined_at  timestamptz not null default now(),
  primary key (project_id, user_id)
);

create index project_members_user_idx on public.project_members (user_id);

-- Role checks used by RLS. SECURITY DEFINER so policies on project_members don't recurse.
create or replace function public.is_project_member(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.project_members
    where project_id = p_project_id and user_id = auth.uid()
  );
$$;

create or replace function public.has_project_role(p_project_id uuid, p_role public.member_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.project_members
    where project_id = p_project_id and user_id = auth.uid() and role = p_role
  );
$$;

create or replace function public.shares_project_with(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.project_members mine
    join public.project_members theirs on theirs.project_id = mine.project_id
    where mine.user_id = auth.uid() and theirs.user_id = p_user_id
  );
$$;

-- ---------------------------------------------------------------------------
-- invites: single-use, 7-day, email-bound. Only the SHA-256 of the token is stored.
-- ---------------------------------------------------------------------------

create table public.invites (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete restrict,
  email       text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  token_hash  text not null unique,
  created_by  uuid not null references public.users (id),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  accepted_by uuid references public.users (id),
  check ((accepted_at is null) = (accepted_by is null))
);

create index invites_project_idx on public.invites (project_id);

-- ---------------------------------------------------------------------------
-- activity_log: append-only, hash-chained per project.
--
-- hash = sha256(prev_hash || '|' || canonical row text). prev_hash of the first row in a project
-- is 64 zeros. Any edit, deletion, or reordering of earlier rows breaks every later hash, which
-- verify_activity_chain() detects. Publishing the latest hash (e.g. in the viva package) anchors it.
-- ---------------------------------------------------------------------------

create table public.activity_log (
  id          bigint generated always as identity primary key,
  project_id  uuid not null references public.projects (id) on delete restrict,
  actor_id    uuid references public.users (id),
  event_type  text not null check (event_type ~ '^[a-z_]+\.[a-z_]+$'),
  entity_type text not null,
  entity_id   text not null,
  payload     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default clock_timestamp(),
  prev_hash   text not null,
  hash        text not null unique
);

create index activity_log_project_idx on public.activity_log (project_id, id);

create or replace function public.activity_log_canonical(
  p_prev_hash text, p_project_id uuid, p_actor_id uuid, p_event_type text,
  p_entity_type text, p_entity_id text, p_payload jsonb, p_created_at timestamptz
)
returns text
language sql
immutable
set search_path = ''
as $$
  select concat_ws('|',
    p_prev_hash,
    p_project_id::text,
    coalesce(p_actor_id::text, ''),
    p_event_type,
    p_entity_type,
    p_entity_id,
    p_payload::text,
    to_char(p_created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
  );
$$;

create or replace function public.activity_log_chain()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prev text;
begin
  -- Serialise appends per project so two concurrent inserts can't fork the chain.
  perform pg_advisory_xact_lock(hashtextextended('activity_log:' || new.project_id::text, 0));

  select hash into v_prev
  from public.activity_log
  where project_id = new.project_id
  order by id desc
  limit 1;

  new.created_at := clock_timestamp();
  new.prev_hash := coalesce(v_prev, repeat('0', 64));
  new.hash := encode(
    extensions.digest(
      public.activity_log_canonical(new.prev_hash, new.project_id, new.actor_id, new.event_type,
                                    new.entity_type, new.entity_id, new.payload, new.created_at),
      'sha256'),
    'hex');
  return new;
end;
$$;

create trigger activity_log_chain
  before insert on public.activity_log
  for each row execute function public.activity_log_chain();

create trigger activity_log_no_update_delete
  before update or delete on public.activity_log
  for each row execute function public.prevent_mutation();

create trigger activity_log_no_truncate
  before truncate on public.activity_log
  for each statement execute function public.prevent_mutation();

-- Internal: called by other SECURITY DEFINER functions/triggers only.
create or replace function public.log_activity(
  p_project_id uuid, p_event_type text, p_entity_type text, p_entity_id text,
  p_payload jsonb default '{}'::jsonb
)
returns bigint
language sql
security definer
set search_path = ''
as $$
  insert into public.activity_log (project_id, actor_id, event_type, entity_type, entity_id, payload, prev_hash, hash)
  values (p_project_id, auth.uid(), p_event_type, p_entity_type, p_entity_id, coalesce(p_payload, '{}'::jsonb), '', '')
  returning id;
$$;

-- Returns one row per broken link (empty result = chain intact).
create or replace function public.verify_activity_chain(p_project_id uuid)
returns table (id bigint, problem text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r record;
  v_expected_prev text := repeat('0', 64);
  v_expected_hash text;
begin
  if not public.is_project_member(p_project_id) and auth.role() is distinct from 'service_role' then
    raise exception 'not a member of this project' using errcode = 'insufficient_privilege';
  end if;

  for r in
    select a.* from public.activity_log a where a.project_id = p_project_id order by a.id
  loop
    if r.prev_hash <> v_expected_prev then
      id := r.id; problem := 'prev_hash does not match previous entry'; return next;
    end if;
    v_expected_hash := encode(
      extensions.digest(
        public.activity_log_canonical(r.prev_hash, r.project_id, r.actor_id, r.event_type,
                                      r.entity_type, r.entity_id, r.payload, r.created_at),
        'sha256'),
      'hex');
    if r.hash <> v_expected_hash then
      id := r.id; problem := 'hash does not match row contents'; return next;
    end if;
    v_expected_prev := r.hash;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

create or replace function public.create_project(
  p_title text, p_description text, p_deadline date, p_citation_style public.citation_style
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_project_id uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = 'insufficient_privilege';
  end if;

  insert into public.projects (title, description, deadline, citation_style, created_by)
  values (btrim(p_title), coalesce(p_description, ''), p_deadline, coalesce(p_citation_style, 'apa'), v_uid)
  returning id into v_project_id;

  insert into public.project_members (project_id, user_id, role)
  values (v_project_id, v_uid, 'professor');

  perform public.log_activity(v_project_id, 'project.created', 'project', v_project_id::text,
    jsonb_build_object('title', btrim(p_title), 'deadline', p_deadline, 'citation_style', coalesce(p_citation_style, 'apa')));

  return v_project_id;
end;
$$;

-- Settings changes are made with a plain UPDATE (RLS: professors only); this trigger logs them.
create or replace function public.log_project_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_changes jsonb := '{}'::jsonb;
begin
  if new.created_by <> old.created_by or new.created_at <> old.created_at then
    raise exception 'created_by and created_at are immutable';
  end if;
  if new.title is distinct from old.title then
    v_changes := v_changes || jsonb_build_object('title', jsonb_build_object('from', old.title, 'to', new.title));
  end if;
  if new.description is distinct from old.description then
    v_changes := v_changes || jsonb_build_object('description', jsonb_build_object('changed', true));
  end if;
  if new.deadline is distinct from old.deadline then
    v_changes := v_changes || jsonb_build_object('deadline', jsonb_build_object('from', old.deadline, 'to', new.deadline));
  end if;
  if new.citation_style is distinct from old.citation_style then
    v_changes := v_changes || jsonb_build_object('citation_style', jsonb_build_object('from', old.citation_style, 'to', new.citation_style));
  end if;
  if v_changes <> '{}'::jsonb then
    perform public.log_activity(new.id, 'project.updated', 'project', new.id::text, v_changes);
  end if;
  return new;
end;
$$;

create trigger projects_log_update
  after update on public.projects
  for each row execute function public.log_project_update();

-- Returns the raw token exactly once; only its hash is stored.
create or replace function public.create_invite(p_project_id uuid, p_email text)
returns table (invite_id uuid, token text, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(p_email));
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
  v_invite public.invites;
begin
  if not public.has_project_role(p_project_id, 'professor') then
    raise exception 'only a professor on this project can invite' using errcode = 'insufficient_privilege';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'invalid email address' using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from public.project_members m join public.users u on u.id = m.user_id
    where m.project_id = p_project_id and u.email = v_email
  ) then
    raise exception 'that person is already a member of this project' using errcode = 'unique_violation';
  end if;

  insert into public.invites (project_id, email, token_hash, created_by)
  values (p_project_id, v_email, encode(extensions.digest(v_token, 'sha256'), 'hex'), auth.uid())
  returning * into v_invite;

  perform public.log_activity(p_project_id, 'invite.created', 'invite', v_invite.id::text,
    jsonb_build_object('email', v_email, 'expires_at', v_invite.expires_at));

  invite_id := v_invite.id;
  token := v_token;
  expires_at := v_invite.expires_at;
  return next;
end;
$$;

-- What the invite page shows before the student has joined (they can't read the project yet).
create or replace function public.get_invite_preview(p_token text)
returns table (project_title text, invited_by text, email text, expires_at timestamptz, status text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.title,
         coalesce(nullif(u.display_name, ''), u.email),
         i.email,
         i.expires_at,
         case
           when i.accepted_at is not null then 'used'
           when i.expires_at <= now() then 'expired'
           else 'valid'
         end
  from public.invites i
  join public.projects p on p.id = i.project_id
  join public.users u on u.id = i.created_by
  where i.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
$$;

create or replace function public.accept_invite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_invite public.invites;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = 'insufficient_privilege';
  end if;

  select * into v_invite
  from public.invites
  where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
  for update;

  if not found then
    raise exception 'invite not found' using errcode = 'no_data_found';
  end if;
  if v_invite.accepted_at is not null then
    raise exception 'invite has already been used' using errcode = 'check_violation';
  end if;
  if v_invite.expires_at <= now() then
    raise exception 'invite has expired' using errcode = 'check_violation';
  end if;

  select email into v_email from public.users where id = v_uid;
  if v_email is distinct from v_invite.email then
    raise exception 'this invite was sent to a different email address' using errcode = 'insufficient_privilege';
  end if;

  if public.is_project_member(v_invite.project_id) then
    raise exception 'you are already a member of this project' using errcode = 'unique_violation';
  end if;

  update public.invites set accepted_at = now(), accepted_by = v_uid where id = v_invite.id;

  insert into public.project_members (project_id, user_id, role)
  values (v_invite.project_id, v_uid, 'student');

  perform public.log_activity(v_invite.project_id, 'member.joined', 'user', v_uid::text,
    jsonb_build_object('role', 'student', 'invite_id', v_invite.id));

  return v_invite.project_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.users           enable row level security;
alter table public.projects        enable row level security;
alter table public.project_members enable row level security;
alter table public.invites         enable row level security;
alter table public.activity_log    enable row level security;

-- users: yourself, and people you share a project with.
create policy users_select on public.users for select to authenticated
  using (id = auth.uid() or public.shares_project_with(id));
create policy users_update_self on public.users for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- projects: members read; professors update settings. Creation goes through create_project().
-- There is deliberately no DELETE policy: project history is evidence.
create policy projects_select on public.projects for select to authenticated
  using (public.is_project_member(id));
create policy projects_update on public.projects for update to authenticated
  using (public.has_project_role(id, 'professor'))
  with check (public.has_project_role(id, 'professor'));

create policy project_members_select on public.project_members for select to authenticated
  using (public.is_project_member(project_id));

create policy invites_select on public.invites for select to authenticated
  using (public.has_project_role(project_id, 'professor'));

create policy activity_log_select on public.activity_log for select to authenticated
  using (public.is_project_member(project_id));

-- ---------------------------------------------------------------------------
-- Privileges: least privilege on top of RLS.
-- ---------------------------------------------------------------------------

revoke all on public.users, public.projects, public.project_members, public.invites, public.activity_log
  from anon, authenticated;

grant select on public.users, public.projects, public.project_members, public.invites, public.activity_log
  to authenticated;
grant update (display_name) on public.users to authenticated;
grant update (title, description, deadline, citation_style) on public.projects to authenticated;

-- Functions: revoke the default PUBLIC execute, then grant only the client-facing RPCs.
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function public.is_project_member(uuid)                        to authenticated;
grant execute on function public.has_project_role(uuid, public.member_role)     to authenticated;
grant execute on function public.shares_project_with(uuid)                      to authenticated;
grant execute on function public.create_project(text, text, date, public.citation_style) to authenticated;
grant execute on function public.create_invite(uuid, text)                      to authenticated;
grant execute on function public.get_invite_preview(text)                       to authenticated;
grant execute on function public.accept_invite(text)                            to authenticated;
grant execute on function public.verify_activity_chain(uuid)                    to authenticated, service_role;

-- New tables and functions in later migrations must opt in explicitly.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
