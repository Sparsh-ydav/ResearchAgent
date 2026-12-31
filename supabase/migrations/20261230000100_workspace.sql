-- Feature 2: the shared workspace. Sections of the paper, live edits, and sources.
--
-- How live editing keeps everyone's work:
--   * An edit is a list of ProseMirror steps. section_steps stores every step, in one agreed order
--     per section, and is append-only.
--   * save_section_steps() accepts steps only if they were made on the latest version. Otherwise it
--     answers 'conflict'; the browser fetches the steps it missed, replays its own on top, and
--     tries again. Nothing is overwritten.
--   * sections.content is the document after the latest step, so pages load without a replay.
--     sections.steps_hash fingerprints every step so far, and is copied into the activity log.
--   * Postgres can't apply steps, so sections.content is whatever the caller sent. The app replays
--     section_steps before a professor approves, and refuses if the result differs.

-- ---------------------------------------------------------------------------
-- Activity log: a fix to Feature 1's chain.
--
-- A row's id was taken before the lock below, so two people writing at the same moment could get
-- ids in the opposite order to the chain, and verify_activity_chain() then reported tampering.
-- Taking the id while holding the lock keeps both in the same order.
-- ---------------------------------------------------------------------------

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
  new.id := nextval(pg_get_serial_sequence('public.activity_log', 'id'));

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

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create type public.section_status as enum ('not_started', 'drafting', 'ready_for_review', 'approved');
create type public.source_kind    as enum ('pdf', 'doi', 'url');
create type public.source_status  as enum ('pending', 'approved', 'questioned');

create table public.sections (
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null references public.projects (id) on delete restrict,
  title          text not null check (title = btrim(title) and char_length(title) between 1 and 120),
  position       integer not null check (position > 0),
  status         public.section_status not null default 'not_started',
  content        jsonb not null default '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb,
  version        integer not null default 0,
  steps_hash     text not null default repeat('0', 64),
  word_count     integer not null default 0,
  last_edited_at timestamptz,
  last_edited_by uuid references public.users (id),
  created_by     uuid references public.users (id),
  created_at     timestamptz not null default now(),
  -- Deferrable so that one statement can renumber a whole project.
  constraint sections_position_key unique (project_id, position) deferrable initially immediate
);

create table public.section_steps (
  id         bigint generated always as identity primary key,
  section_id uuid not null references public.sections (id) on delete restrict,
  project_id uuid not null references public.projects (id) on delete restrict,
  version    integer not null check (version > 0), -- the section's version after this step
  step       jsonb not null,
  client_id  text not null check (char_length(client_id) between 1 and 64),
  author_id  uuid not null references public.users (id),
  created_at timestamptz not null default now(),
  unique (section_id, version)
);

create trigger section_steps_no_update_delete
  before update or delete on public.section_steps
  for each row execute function public.prevent_mutation();

create trigger section_steps_no_truncate
  before truncate on public.section_steps
  for each statement execute function public.prevent_mutation();

create table public.sources (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete restrict,
  kind        public.source_kind not null,
  title       text not null check (title = btrim(title) and char_length(title) between 1 and 500),
  authors     text not null default '' check (char_length(authors) <= 1000),
  year        integer check (year between 1000 and 2200),
  link        text check (char_length(link) <= 2000 and link ~* '^https?://[^\s/]+'),
  file_path   text unique,
  uploaded_by uuid not null references public.users (id),
  created_at  timestamptz not null default now(),
  status      public.source_status not null default 'pending',
  review_note text not null default '' check (char_length(review_note) <= 2000),
  reviewed_by uuid references public.users (id),
  reviewed_at timestamptz,
  check ((kind = 'pdf') = (file_path is not null)),
  check (kind = 'pdf' or link is not null),
  check ((status = 'pending') = (reviewed_by is null)),
  check ((reviewed_by is null) = (reviewed_at is null))
);

create index sources_project_idx on public.sources (project_id, created_at);

-- save_section_steps() looks for a recent "section.edited" entry on every autosave.
create index activity_log_entity_idx on public.activity_log (entity_id, event_type, created_at);

-- ---------------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------------

-- Realtime topics are 'project:<uuid>' and files are '<project uuid>/<file uuid>.pdf'. Both return
-- null for anything else, so a malformed name is refused instead of raising a cast error.
create or replace function public.topic_project_id(p_topic text)
returns uuid language sql immutable set search_path = ''
as $$
  select case when p_topic ~ '^project:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    then substr(p_topic, 9)::uuid end;
$$;

create or replace function public.source_file_project_id(p_name text)
returns uuid language sql immutable set search_path = ''
as $$
  select case when p_name ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.pdf$'
    then split_part(p_name, '/', 1)::uuid end;
$$;

-- btrim() strips only spaces. This also strips tabs, line breaks and invisible Unicode spaces, so
-- text that looks blank counts as blank.
create or replace function public.trim_text(p_text text)
returns text language sql immutable set search_path = ''
as $$
  select regexp_replace(coalesce(p_text, ''),
    '^[\s\u0085\u00a0\u1680\u2000-\u200f\u2028\u2029\u202f\u205f\u2060\u3000\ufeff]+|[\s\u0085\u00a0\u1680\u2000-\u200f\u2028\u2029\u202f\u205f\u2060\u3000\ufeff]+$', '', 'g');
$$;

create or replace function public.content_hash(p_content jsonb)
returns text language sql immutable set search_path = ''
as $$
  select encode(extensions.digest(p_content::text, 'sha256'), 'hex');
$$;

-- Tells everyone who has the project open. Sent only if the transaction commits.
create or replace function public.broadcast_project(p_project_id uuid, p_event text, p_payload jsonb)
returns void language sql security definer set search_path = ''
as $$
  select realtime.send(p_payload, p_event, 'project:' || p_project_id::text, true);
$$;

-- Words in a Tiptap document: runs of non-space characters, counted per block of text so that
-- bold inside a word doesn't split it. src/lib/words.ts counts the same way.
create or replace function public.count_words(p_content jsonb)
returns integer language sql immutable set search_path = ''
as $$
  select coalesce(sum((
    select count(*) from regexp_matches((
      select string_agg(coalesce(child.node ->> 'text', ' '), '' order by child.i)
      from jsonb_array_elements(block -> 'content') with ordinality as child (node, i)
    ), '\S+', 'g')
  )), 0)::integer
  from jsonb_path_query(p_content, 'strict $.** ? (@.type() == "object" && exists (@.content[*] ? (@.type == "text")))') as block;
$$;

create or replace function public.add_default_sections(p_project_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_titles constant text[] := array['Abstract', 'Introduction', 'Literature Review', 'Methodology',
                                    'Results', 'Discussion', 'Conclusion', 'References'];
begin
  insert into public.sections (project_id, title, position, created_by)
  select p_project_id, t.title, t.i, auth.uid()
  from unnest(v_titles) with ordinality as t (title, i);

  perform public.log_activity(p_project_id, 'section.defaults_added', 'project', p_project_id::text,
    jsonb_build_object('titles', to_jsonb(v_titles)));
end;
$$;

-- ---------------------------------------------------------------------------
-- RPCs: sections
-- ---------------------------------------------------------------------------

-- As in Feature 1, plus the standard sections.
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

  perform public.add_default_sections(v_project_id);

  return v_project_id;
end;
$$;

create or replace function public.add_section(p_project_id uuid, p_title text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text := public.trim_text(p_title);
  v_count integer;
  v_id uuid;
begin
  if not public.is_project_member(p_project_id) then
    raise exception 'project not found' using errcode = 'insufficient_privilege';
  end if;
  if char_length(v_title) not between 1 and 120 then
    raise exception 'a section title must be 1 to 120 characters' using errcode = 'check_violation';
  end if;

  -- One reorder at a time. NO KEY, so a save (which references the project) can't deadlock with it.
  perform 1 from public.projects where id = p_project_id for no key update;
  select count(*) into v_count from public.sections where project_id = p_project_id;
  if v_count >= 50 then
    raise exception 'a project can have at most 50 sections' using errcode = 'check_violation';
  end if;

  insert into public.sections (project_id, title, position, created_by)
  values (p_project_id, v_title, v_count + 1, auth.uid())
  returning id into v_id;

  perform public.log_activity(p_project_id, 'section.added', 'section', v_id::text,
    jsonb_build_object('title', v_title, 'position', v_count + 1));
  perform public.broadcast_project(p_project_id, 'sections', jsonb_build_object('section_id', v_id));
  return v_id;
end;
$$;

-- Moves a section to a 1-based position and shifts the ones between.
create or replace function public.move_section(p_section_id uuid, p_position integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_section public.sections;
  v_count integer;
  v_to integer;
begin
  select * into v_section from public.sections where id = p_section_id;
  if not found or not public.is_project_member(v_section.project_id) then
    raise exception 'section not found' using errcode = 'insufficient_privilege';
  end if;

  perform 1 from public.projects where id = v_section.project_id for no key update;
  -- Wait for every save in progress before changing any row. Otherwise a save can wait on a position
  -- this has already changed, while this waits on the row being saved.
  perform 1 from public.sections where project_id = v_section.project_id order by id for update;
  select * into v_section from public.sections where id = p_section_id; -- may have moved while waiting
  select count(*) into v_count from public.sections where project_id = v_section.project_id;
  v_to := least(greatest(coalesce(p_position, v_section.position), 1), v_count);
  if v_to = v_section.position then return; end if;

  update public.sections
  set position = case
    when id = p_section_id then v_to
    when v_to > v_section.position then position - 1
    else position + 1
  end
  where project_id = v_section.project_id
    and position between least(v_to, v_section.position) and greatest(v_to, v_section.position);

  perform public.log_activity(v_section.project_id, 'section.moved', 'section', p_section_id::text,
    jsonb_build_object('title', v_section.title, 'from', v_section.position, 'to', v_to));
  perform public.broadcast_project(v_section.project_id, 'sections', jsonb_build_object('section_id', p_section_id));
end;
$$;

-- Appends edits made on top of p_base_version. p_content is the document after them.
-- Returns {"status": "saved" | "conflict", "version": <current version>}.
create or replace function public.save_section_steps(
  p_section_id uuid, p_base_version integer, p_client_id text, p_steps jsonb, p_content jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_section public.sections;
  v_step jsonb;
  v_version integer;
  v_hash text;
  v_words integer;
  v_status public.section_status;
begin
  select * into v_section from public.sections where id = p_section_id for update;
  if not found or not public.is_project_member(v_section.project_id) then
    raise exception 'section not found' using errcode = 'insufficient_privilege';
  end if;
  if not public.has_project_role(v_section.project_id, 'student') then
    raise exception 'only a student on this project can edit the paper' using errcode = 'insufficient_privilege';
  end if;
  if p_base_version is distinct from v_section.version then
    return jsonb_build_object('status', 'conflict', 'version', v_section.version);
  end if;
  if jsonb_typeof(p_steps) is distinct from 'array' or jsonb_array_length(p_steps) not between 1 and 500
     or p_content ->> 'type' is distinct from 'doc'
     or octet_length(p_content::text) > 2000000 or octet_length(p_steps::text) > 2000000 then
    raise exception 'that edit is not valid or is too large' using errcode = 'check_violation';
  end if;

  v_version := v_section.version;
  v_hash := v_section.steps_hash;
  for v_step in select value from jsonb_array_elements(p_steps) loop
    if jsonb_typeof(v_step -> 'stepType') is distinct from 'string' then
      raise exception 'that edit is not valid or is too large' using errcode = 'check_violation';
    end if;
    v_version := v_version + 1;
    insert into public.section_steps (section_id, project_id, version, step, client_id, author_id)
    values (p_section_id, v_section.project_id, v_version, v_step, p_client_id, v_uid);
    v_hash := encode(extensions.digest(
      concat_ws('|', v_hash, p_section_id::text, v_version::text, v_uid::text, v_step::text), 'sha256'), 'hex');
  end loop;

  v_words := public.count_words(p_content);
  -- An approval covers the text the professor read, so any later edit reopens the section.
  v_status := case when v_section.status in ('not_started', 'approved') then 'drafting' else v_section.status end;

  update public.sections
  set content = p_content, version = v_version, steps_hash = v_hash, word_count = v_words,
      status = v_status, last_edited_at = now(), last_edited_by = v_uid
  where id = p_section_id;

  -- Every step is kept above. The log gets one entry per person and section every 15 minutes, so
  -- the timeline stays readable; steps_hash ties the entry to the steps.
  if not exists (
    select 1 from public.activity_log
    where project_id = v_section.project_id and entity_id = p_section_id::text
      and event_type = 'section.edited' and actor_id = v_uid
      and created_at > now() - interval '15 minutes'
  ) then
    perform public.log_activity(v_section.project_id, 'section.edited', 'section', p_section_id::text,
      jsonb_build_object('title', v_section.title, 'version', v_version, 'word_count', v_words, 'steps_hash', v_hash,
                         'content_hash', public.content_hash(p_content)));
  end if;
  if v_status <> v_section.status then
    perform public.log_activity(v_section.project_id, 'section.status_changed', 'section', p_section_id::text,
      jsonb_build_object('title', v_section.title, 'from', v_section.status, 'to', v_status, 'reason', 'edited',
                         'version', v_version, 'word_count', v_words, 'steps_hash', v_hash,
                         'content_hash', public.content_hash(p_content)));
  end if;

  -- Large edits are announced without their steps; browsers then fetch them.
  perform public.broadcast_project(v_section.project_id, 'steps', jsonb_build_object(
    'section_id', p_section_id, 'base_version', v_section.version, 'version', v_version,
    'client_id', p_client_id, 'word_count', v_words, 'status', v_status, 'last_edited_at', now(),
    'steps', case when octet_length(p_steps::text) <= 100000 then p_steps end));

  return jsonb_build_object('status', 'saved', 'version', v_version);
end;
$$;

-- p_version is the version the caller has on screen: nobody approves text they haven't seen.
create or replace function public.set_section_status(
  p_section_id uuid, p_status public.section_status, p_version integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_section public.sections;
  v_is_professor boolean;
begin
  select * into v_section from public.sections where id = p_section_id for update;
  if not found or not public.is_project_member(v_section.project_id) then
    raise exception 'section not found' using errcode = 'insufficient_privilege';
  end if;
  v_is_professor := public.has_project_role(v_section.project_id, 'professor');

  if p_status is null or p_status = 'not_started' then
    raise exception 'that status can''t be set by hand' using errcode = 'check_violation';
  end if;
  if p_status = 'approved' and not v_is_professor then
    raise exception 'only a professor can approve a section' using errcode = 'insufficient_privilege';
  end if;
  if v_section.status = 'approved' and not v_is_professor then
    raise exception 'only a professor can reopen an approved section' using errcode = 'insufficient_privilege';
  end if;
  if p_version is distinct from v_section.version then
    raise exception 'this section has changed since you opened it' using errcode = 'check_violation';
  end if;
  if v_section.word_count = 0 and p_status in ('ready_for_review', 'approved') then
    raise exception 'this section has no text yet' using errcode = 'check_violation';
  end if;
  if p_status = v_section.status then return; end if;

  update public.sections set status = p_status where id = p_section_id;

  perform public.log_activity(v_section.project_id, 'section.status_changed', 'section', p_section_id::text,
    jsonb_build_object('title', v_section.title, 'from', v_section.status, 'to', p_status,
                       'version', v_section.version, 'word_count', v_section.word_count, 'steps_hash', v_section.steps_hash,
                       'content_hash', public.content_hash(v_section.content)));
  perform public.broadcast_project(v_section.project_id, 'sections', jsonb_build_object('section_id', p_section_id));
end;
$$;

-- ---------------------------------------------------------------------------
-- RPCs: sources
-- ---------------------------------------------------------------------------

-- p_link is a full http(s) address; a DOI is stored as https://doi.org/<doi>.
-- p_file_path names a PDF the caller has already uploaded to the private 'sources' bucket.
create or replace function public.add_source(
  p_project_id uuid, p_kind public.source_kind, p_title text, p_authors text, p_year integer,
  p_link text, p_file_path text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_title text := public.trim_text(p_title);
  v_link text := nullif(public.trim_text(p_link), '');
begin
  if not public.is_project_member(p_project_id) then
    raise exception 'project not found' using errcode = 'insufficient_privilege';
  end if;
  if p_kind = 'doi' and coalesce(v_link, '') !~ '^https://doi\.org/10\.[0-9]{4,9}/\S+$' then
    raise exception 'that DOI is not valid' using errcode = 'check_violation';
  end if;
  if p_kind = 'pdf' then
    if public.source_file_project_id(p_file_path) is distinct from p_project_id or not exists (
      select 1 from storage.objects
      where bucket_id = 'sources' and name = p_file_path and owner_id = auth.uid()::text
    ) then
      raise exception 'the uploaded file was not found' using errcode = 'check_violation';
    end if;
  elsif p_file_path is not null then
    raise exception 'only a PDF source has a file' using errcode = 'check_violation';
  end if;

  if char_length(v_title) not between 1 and 500 then
    raise exception 'a source title must be 1 to 500 characters' using errcode = 'check_violation';
  end if;

  insert into public.sources (project_id, kind, title, authors, year, link, file_path, uploaded_by)
  values (p_project_id, p_kind, v_title, public.trim_text(p_authors), p_year, v_link, p_file_path, auth.uid())
  returning id into v_id;

  perform public.log_activity(p_project_id, 'source.added', 'source', v_id::text,
    jsonb_build_object('kind', p_kind, 'title', v_title, 'link', v_link, 'file_path', p_file_path));
  perform public.broadcast_project(p_project_id, 'sources', jsonb_build_object('source_id', v_id));
  return v_id;
end;
$$;

create or replace function public.review_source(p_source_id uuid, p_status public.source_status, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source public.sources;
  v_note text := public.trim_text(p_note);
begin
  select * into v_source from public.sources where id = p_source_id for update;
  if not found or not public.is_project_member(v_source.project_id) then
    raise exception 'source not found' using errcode = 'insufficient_privilege';
  end if;
  if not public.has_project_role(v_source.project_id, 'professor') then
    raise exception 'only a professor on this project can review sources' using errcode = 'insufficient_privilege';
  end if;
  if p_status is null or p_status = 'pending' then
    raise exception 'choose approved or questioned' using errcode = 'check_violation';
  end if;
  if p_status = 'questioned' and v_note = '' then
    raise exception 'add a note so the student knows what to fix' using errcode = 'check_violation';
  end if;

  update public.sources
  set status = p_status, review_note = v_note, reviewed_by = auth.uid(), reviewed_at = now()
  where id = p_source_id;

  perform public.log_activity(v_source.project_id, 'source.reviewed', 'source', p_source_id::text,
    jsonb_build_object('title', v_source.title, 'from', v_source.status, 'to', p_status, 'note', v_note));
  perform public.broadcast_project(v_source.project_id, 'sources', jsonb_build_object('source_id', p_source_id));
end;
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security and privileges
-- ---------------------------------------------------------------------------

alter table public.sections      enable row level security;
alter table public.section_steps enable row level security;
alter table public.sources       enable row level security;

create policy sections_select on public.sections for select to authenticated
  using (public.is_project_member(project_id));
create policy section_steps_select on public.section_steps for select to authenticated
  using (public.is_project_member(project_id));
create policy sources_select on public.sources for select to authenticated
  using (public.is_project_member(project_id));

revoke all on public.sections, public.section_steps, public.sources from anon, authenticated;
grant select on public.sections, public.section_steps, public.sources to authenticated;

revoke execute on function public.trim_text(text), public.content_hash(jsonb), public.topic_project_id(text), public.source_file_project_id(text),
  public.broadcast_project(uuid, text, jsonb), public.count_words(jsonb), public.add_default_sections(uuid),
  public.add_section(uuid, text), public.move_section(uuid, integer),
  public.save_section_steps(uuid, integer, text, jsonb, jsonb),
  public.set_section_status(uuid, public.section_status, integer),
  public.add_source(uuid, public.source_kind, text, text, integer, text, text),
  public.review_source(uuid, public.source_status, text)
  from public, anon, authenticated;

grant execute on function public.topic_project_id(text), public.source_file_project_id(text), -- used by policies
  public.add_section(uuid, text), public.move_section(uuid, integer),
  public.save_section_steps(uuid, integer, text, jsonb, jsonb),
  public.set_section_status(uuid, public.section_status, integer),
  public.add_source(uuid, public.source_kind, text, text, integer, text, text),
  public.review_source(uuid, public.source_status, text)
  to authenticated;

-- Realtime: members listen on their project's private topic. Browsers may only announce who is
-- viewing (presence); edits are broadcast by the functions above, so they can't be forged.
create policy project_topic_read on realtime.messages for select to authenticated
  using (extension in ('broadcast', 'presence') and public.is_project_member(public.topic_project_id((select realtime.topic()))));
create policy project_topic_presence on realtime.messages for insert to authenticated
  with check (extension = 'presence' and public.is_project_member(public.topic_project_id((select realtime.topic()))));

-- Storage: a private bucket. Members add and open their project's files. No update or delete.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sources', 'sources', false, 20971520, array['application/pdf']);

create policy source_files_read on storage.objects for select to authenticated
  using (bucket_id = 'sources' and public.is_project_member(public.source_file_project_id(name)));
create policy source_files_add on storage.objects for insert to authenticated
  with check (bucket_id = 'sources' and public.is_project_member(public.source_file_project_id(name)));

-- ---------------------------------------------------------------------------
-- Existing projects get the standard sections too.
-- ---------------------------------------------------------------------------

select public.add_default_sections(p.id) from public.projects p order by p.created_at;
