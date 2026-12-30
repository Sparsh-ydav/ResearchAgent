-- Feature 5: version history. section_versions is append-only.
--
-- A version is saved by the database itself, in the same transaction as what caused it:
--   manual      the student pressed "Save version"
--   status      the section's status changed
--   suggestion  a professor approved an AI suggestion
--   autosave    15 minutes after the first edit that no version holds yet, on the next edit
--   restore     an older version was brought back (which adds a version; nothing is removed)
--
-- Before a suggestion or a restore, edits that no version holds yet are saved as an autosave, so
-- they can be brought back too and the new version's diff shows only its own change.

create type public.version_reason as enum ('manual', 'status', 'suggestion', 'autosave', 'restore');

create table public.section_versions (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects (id) on delete restrict,
  section_id    uuid not null references public.sections (id) on delete restrict,
  number        integer not null check (number > 0), -- 1, 2, 3 within the section
  reason        public.version_reason not null,
  restored_from uuid references public.section_versions (id),
  title         text not null,
  status        public.section_status not null,
  content       jsonb not null,
  step_version  integer not null, -- sections.version at this point
  steps_hash    text not null,
  word_count    integer not null,
  diff          jsonb not null, -- [{"op": "removed" | "added", "line": n, "text": "..."}] by paragraph
  author_id     uuid not null references public.users (id),
  created_at    timestamptz not null default clock_timestamp(),
  unique (section_id, number),
  check ((reason = 'restore') = (restored_from is not null))
);
create index section_versions_project_idx on public.section_versions (project_id, created_at);

create trigger section_versions_no_update_delete before update or delete on public.section_versions
  for each row execute function public.prevent_mutation();
create trigger section_versions_no_truncate before truncate on public.section_versions
  for each statement execute function public.prevent_mutation();

-- What changed between two texts, by line (one line per paragraph). Removed lines are numbered in
-- the old text, added lines in the new one. Longest common subsequence after skipping the shared
-- start and end; a rewrite too large to compare is recorded as everything removed, then added.
create or replace function public.diff_lines(p_old text, p_new text)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  a text[] := case when p_old = '' then '{}' else string_to_array(p_old, E'\n') end;
  b text[] := case when p_new = '' then '{}' else string_to_array(p_new, E'\n') end;
  n integer := cardinality(a);
  m integer := cardinality(b);
  s integer := 0; -- lines shared at the start
  w integer;
  t integer[];    -- LCS lengths, row by row
  i integer;
  j integer;
  v_out jsonb[] := '{}';
begin
  while s < n and s < m and a[s + 1] = b[s + 1] loop s := s + 1; end loop;
  while n > s and m > s and a[n] = b[m] loop n := n - 1; m := m - 1; end loop;

  i := s + 1; j := s + 1;
  if (n - s)::bigint * (m - s) between 1 and 40000 then
    w := m - s + 1;
    t := array_fill(0, array[(n - s + 1) * w]);
    for x in reverse n - s .. 1 loop
      for y in reverse m - s .. 1 loop
        t[(x - 1) * w + y] := case when a[s + x] = b[s + y] then t[x * w + y + 1] + 1
                                   else greatest(t[x * w + y], t[(x - 1) * w + y + 1]) end;
      end loop;
    end loop;
    while i <= n and j <= m loop
      if a[i] = b[j] then i := i + 1; j := j + 1;
      elsif t[(i - s) * w + j - s] >= t[(i - s - 1) * w + j - s + 1] then
        v_out := v_out || jsonb_build_object('op', 'removed', 'line', i, 'text', a[i]); i := i + 1;
      else
        v_out := v_out || jsonb_build_object('op', 'added', 'line', j, 'text', b[j]); j := j + 1;
      end if;
    end loop;
  end if;
  while i <= n loop v_out := v_out || jsonb_build_object('op', 'removed', 'line', i, 'text', a[i]); i := i + 1; end loop;
  while j <= m loop v_out := v_out || jsonb_build_object('op', 'added', 'line', j, 'text', b[j]); j := j + 1; end loop;
  return to_jsonb(v_out);
end;
$$;

-- Internal. Saves the section as it is now. An autosave belongs to whoever wrote the text last. Callers hold the section's row lock.
create or replace function public.add_section_version(
  p_section_id uuid, p_reason public.version_reason, p_restored_from uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_section public.sections;
  v_last public.section_versions;
  v_id uuid;
begin
  select * into v_section from public.sections where id = p_section_id;
  select * into v_last from public.section_versions where section_id = p_section_id order by number desc limit 1;

  insert into public.section_versions (project_id, section_id, number, reason, restored_from, title, status, content,
                                       step_version, steps_hash, word_count, diff, author_id)
  values (v_section.project_id, p_section_id, coalesce(v_last.number, 0) + 1, p_reason, p_restored_from, v_section.title,
          v_section.status, v_section.content, v_section.version, v_section.steps_hash, v_section.word_count,
          public.diff_lines(coalesce(public.content_text(v_last.content), ''), public.content_text(v_section.content)),
          case when p_reason = 'autosave' then coalesce(v_section.last_edited_by, auth.uid()) else auth.uid() end)
  returning id into v_id;

  perform public.log_activity(v_section.project_id, 'version.saved', 'section_version', v_id::text,
    jsonb_build_object('section_id', p_section_id, 'section', v_section.title, 'number', coalesce(v_last.number, 0) + 1,
                       'reason', p_reason, 'restored_from', p_restored_from, 'word_count', v_section.word_count,
                       'steps_hash', v_section.steps_hash, 'content_hash', public.content_hash(v_section.content)));
  perform public.broadcast_project(v_section.project_id, 'versions', jsonb_build_object('section_id', p_section_id));
  return v_id;
end;
$$;

-- Status changes, wherever they come from (set by hand, or an edit that reopens the section).
create or replace function public.version_on_status_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if coalesce(current_setting('app.version_follows', true), '') <> 'yes' then
    perform public.add_section_version(new.id, 'status');
  end if;
  return null;
end;
$$;
create trigger sections_version_on_status
  after update of status on public.sections
  for each row when (old.status is distinct from new.status)
  execute function public.version_on_status_change();

-- Autosaves: on an edit, if the oldest edit that no version holds is at least 15 minutes old.
create or replace function public.version_on_edit()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_last public.section_versions;
  v_first timestamptz;
begin
  if current_setting('app.version_follows', true) = 'yes' then return null; end if;
  select * into v_last from public.section_versions where section_id = new.id order by number desc limit 1;
  select created_at into v_first from public.section_steps
  where section_id = new.id and version > coalesce(v_last.step_version, 0)
  order by version limit 1;
  if v_first <= now() - interval '15 minutes' and public.without_anchors(new.content) is distinct from public.without_anchors(v_last.content)
     and public.without_anchors(new.content) <> public.without_anchors(old.content) then -- a comment isn't an edit
    perform public.add_section_version(new.id, 'autosave');
  end if;
  return null;
end;
$$;
create trigger sections_version_on_edit
  after update of version on public.sections
  for each row when (old.status is not distinct from new.status and old.version < new.version)
  execute function public.version_on_edit();

-- Internal. append_section_steps() for a change that gets a version of its own right after: first
-- saves what no version holds yet, then keeps the triggers above from adding a second copy.
create or replace function public.append_versioned_steps(
  p_section public.sections, p_client_id text, p_steps jsonb, p_content jsonb
)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_version integer;
begin
  if public.without_anchors(p_section.content) is distinct from public.without_anchors(coalesce(
    (select content from public.section_versions where section_id = p_section.id order by number desc limit 1),
    '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb)) then
    perform public.add_section_version(p_section.id, 'autosave');
  end if;
  perform set_config('app.version_follows', 'yes', true);
  v_version := public.append_section_steps(p_section, p_client_id, p_steps, p_content);
  perform set_config('app.version_follows', '', true);
  return v_version;
end;
$$;

create or replace function public.version_on_approved_suggestion()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform public.add_section_version((select section_id from public.ai_suggestions where id = new.suggestion_id), 'suggestion');
  return null;
end;
$$;
create trigger ai_suggestion_decisions_version
  after insert on public.ai_suggestion_decisions
  for each row when (new.decision = 'approved')
  execute function public.version_on_approved_suggestion();

-- "Save version". p_version is the version on the student's screen, with every edit saved.
create or replace function public.save_section_version(p_section_id uuid, p_version integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_section public.sections;
begin
  select * into v_section from public.sections where id = p_section_id for update;
  if not found or not public.is_project_member(v_section.project_id) then
    raise exception 'section not found' using errcode = 'insufficient_privilege';
  end if;
  if not public.has_project_role(v_section.project_id, 'student') then
    raise exception 'only a student on this project can save a version' using errcode = 'insufficient_privilege';
  end if;
  if p_version is distinct from v_section.version then
    raise exception 'this section has changed since you opened it' using errcode = 'check_violation';
  end if;
  if public.without_anchors(v_section.content) = public.without_anchors(coalesce(
    (select content from public.section_versions where section_id = p_section_id order by number desc limit 1),
    '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb)) then
    raise exception 'nothing has changed since the last version' using errcode = 'check_violation';
  end if;
  return public.add_section_version(p_section_id, 'manual');
end;
$$;

-- Brings back an older version as a new edit. Answers like save_section_steps(). p_content is the
-- version's content, and p_steps the one step that replaces everything in the section with it:
--   [{"stepType": "replace", "from": 0, "to": <size of the current document's content>,
--     "slice": {"content": <the version's content.content>}}]
create or replace function public.restore_section_version(
  p_version_id uuid, p_base_version integer, p_client_id text, p_steps jsonb, p_content jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.section_versions;
  v_section public.sections;
  v_version integer;
begin
  select * into v_old from public.section_versions where id = p_version_id;
  if not found or not public.is_project_member(v_old.project_id) then
    raise exception 'version not found' using errcode = 'insufficient_privilege';
  end if;
  if not public.has_project_role(v_old.project_id, 'student') then
    raise exception 'only a student on this project can restore a version' using errcode = 'insufficient_privilege';
  end if;
  select * into v_section from public.sections where id = v_old.section_id for update;
  if p_base_version is distinct from v_section.version then
    return jsonb_build_object('status', 'conflict', 'version', v_section.version);
  end if;
  if p_content is distinct from v_old.content
     or p_steps is distinct from jsonb_build_array(jsonb_build_object('stepType', 'replace', 'from', 0, 'to', public.node_size(v_section.content) - 2,
                                                                      'slice', jsonb_build_object('content', v_old.content -> 'content'))) then
    raise exception 'that edit is not the version you chose' using errcode = 'check_violation';
  end if;
  if public.without_anchors(v_section.content) = public.without_anchors(v_old.content) then
    raise exception 'the section already reads like that version' using errcode = 'check_violation';
  end if;

  v_version := public.append_versioned_steps(v_section, p_client_id, p_steps, p_content);
  perform public.add_section_version(v_section.id, 'restore', p_version_id);
  return jsonb_build_object('status', 'saved', 'version', v_version);
end;
$$;

alter table public.section_versions enable row level security;
create policy section_versions_select on public.section_versions for select to authenticated
  using (public.is_project_member(project_id));
revoke all on public.section_versions from anon, authenticated;
grant select on public.section_versions to authenticated;

revoke execute on function public.diff_lines(text, text),
  public.add_section_version(uuid, public.version_reason, uuid), public.version_on_status_change(),
  public.append_versioned_steps(public.sections, text, jsonb, jsonb),
  public.version_on_edit(), public.version_on_approved_suggestion(),
  public.save_section_version(uuid, integer), public.restore_section_version(uuid, integer, text, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.save_section_version(uuid, integer),
  public.restore_section_version(uuid, integer, text, jsonb, jsonb) to authenticated;
