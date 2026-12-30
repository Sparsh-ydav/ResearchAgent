-- Feature 3: comments anchored to the text.
--
--   * A thread is anchored by a 'comment' mark in the document that carries the thread's id, so the
--     anchor moves with the words. The quoted text is kept too, in case those words are deleted.
--   * Adding the mark is an edit to the document, so it goes through the same ordered step log. A
--     professor can't type in the paper, so open_comment_thread() accepts nothing but that mark and
--     checks that everything else in the document is unchanged.
--   * Comments are append-only. Resolving and reopening are kept in the activity log.

create table public.comment_threads (
  id          uuid primary key, -- chosen by the browser, because the mark carries it
  project_id  uuid not null references public.projects (id) on delete restrict,
  section_id  uuid not null references public.sections (id) on delete restrict,
  quoted_text text not null check (char_length(quoted_text) between 1 and 5000),
  created_by  uuid not null references public.users (id),
  created_at  timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.users (id),
  check ((resolved_at is null) = (resolved_by is null))
);
create index comment_threads_section_idx on public.comment_threads (section_id, created_at);
create index comment_threads_project_idx on public.comment_threads (project_id);

create table public.comments (
  id         uuid primary key default gen_random_uuid(),
  thread_id  uuid not null references public.comment_threads (id) on delete restrict,
  project_id uuid not null references public.projects (id) on delete restrict,
  author_id  uuid not null references public.users (id),
  body       text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default clock_timestamp()
);
create index comments_thread_idx on public.comments (thread_id, created_at);
create index comments_project_idx on public.comments (project_id, created_at);

create trigger comments_no_update_delete
  before update or delete on public.comments
  for each row execute function public.prevent_mutation();
create trigger comments_no_truncate
  before truncate on public.comments
  for each statement execute function public.prevent_mutation();

-- A thread can be resolved and reopened. Nothing else about it ever changes.
create trigger comment_threads_only_resolve
  before update on public.comment_threads
  for each row when (to_jsonb(old) - '{resolved_at,resolved_by}'::text[] is distinct from to_jsonb(new) - '{resolved_at,resolved_by}'::text[])
  execute function public.prevent_mutation();
create trigger comment_threads_no_delete
  before delete on public.comment_threads
  for each row execute function public.prevent_mutation();
create trigger comment_threads_no_truncate
  before truncate on public.comment_threads
  for each statement execute function public.prevent_mutation();

-- When each person last looked at a thread. Private to them, and not part of the project's record.
create table public.comment_reads (
  thread_id uuid not null references public.comment_threads (id) on delete restrict,
  user_id   uuid not null references public.users (id) on delete restrict,
  read_at   timestamptz not null default clock_timestamp(),
  primary key (thread_id, user_id)
);

-- ---------------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------------

-- The document's words, one line per block of text, without any formatting.
create or replace function public.content_text(p_content jsonb)
returns text language sql immutable set search_path = ''
as $$
  select coalesce(string_agg((
    select string_agg(coalesce(child.node ->> 'text', ' '), '' order by child.i)
    from jsonb_array_elements(b.block -> 'content') with ordinality as child (node, i)
  ), E'\n' order by b.i), '')
  from jsonb_path_query(p_content, 'strict $.** ? (@.type() == "object" && exists (@.content[*] ? (@.type == "text")))')
    with ordinality as b (block, i);
$$;

-- The words that carry a given mark.
create or replace function public.marked_text(p_content jsonb, p_mark text, p_id uuid)
returns text language sql immutable set search_path = ''
as $$
  select coalesce(string_agg(t.node ->> 'text', '' order by t.i), '')
  from jsonb_path_query(p_content, 'strict $.** ? (@.type() == "object" && @.type == "text")') with ordinality as t (node, i)
  where t.node -> 'marks' @> jsonb_build_array(jsonb_build_object('type', p_mark, 'attrs', jsonb_build_object('id', p_id)));
$$;

-- A document without its comment and suggestion marks (or without those of one id), with the text
-- they had split joined again. Two documents that differ only in such marks become equal.
create or replace function public.without_anchors(p_node jsonb, p_id uuid default null)
returns jsonb language plpgsql immutable set search_path = ''
as $$
declare
  v_marks jsonb;
  v_child jsonb;
  v_content jsonb[] := '{}';
  v_last jsonb;
begin
  if jsonb_typeof(p_node -> 'marks') = 'array' then
    select jsonb_agg(m.mark order by m.i) into v_marks
    from jsonb_array_elements(p_node -> 'marks') with ordinality as m (mark, i)
    where not coalesce(m.mark ->> 'type' in ('comment', 'suggestion')
                       and (p_id is null or m.mark -> 'attrs' ->> 'id' = p_id::text), false);
    p_node := case when v_marks is null then p_node - 'marks' else jsonb_set(p_node, '{marks}', v_marks) end;
  end if;
  if jsonb_typeof(p_node -> 'content') = 'array' then
    for v_child in select value from jsonb_array_elements(p_node -> 'content') loop
      v_child := public.without_anchors(v_child, p_id);
      if v_child ->> 'type' = 'text' and v_last ->> 'type' = 'text' and v_child - 'text' = v_last - 'text' then
        v_last := jsonb_set(v_last, '{text}', to_jsonb((v_last ->> 'text') || (v_child ->> 'text')));
        v_content[cardinality(v_content)] := v_last;
      else
        v_content := v_content || v_child;
        v_last := v_child;
      end if;
    end loop;
    p_node := jsonb_set(p_node, '{content}', to_jsonb(v_content));
  end if;
  return p_node;
end;
$$;

-- How much room a node takes in ProseMirror's positions: text one per UTF-16 unit (so most emoji
-- take two), a line break one, and any other node its content and two. A line break is the only
-- leaf in src/lib/sync/schema.ts; tests/unit/positions.test.ts fails if another is added.
create or replace function public.node_size(p_node jsonb)
returns integer language plpgsql immutable set search_path = ''
as $$
declare
  v_child jsonb;
  v_size integer := 2;
begin
  if p_node ->> 'type' = 'text' then
    return char_length(p_node ->> 'text') + char_length(regexp_replace(p_node ->> 'text', '[\u0001-\uffff]+', '', 'g'));
  elsif p_node ->> 'type' = 'hardBreak' then
    return 1;
  end if;
  if jsonb_typeof(p_node -> 'content') = 'array' then
    for v_child in select value from jsonb_array_elements(p_node -> 'content') loop
      v_size := v_size + public.node_size(v_child);
    end loop;
  end if;
  return v_size;
end;
$$;

-- Every piece of text and line break in a document, with its ProseMirror positions.
-- Pieces that touch are in the same block.
create or replace function public.inline_nodes(p_node jsonb, p_start integer default 0)
returns table (from_pos integer, to_pos integer, node jsonb)
language plpgsql immutable set search_path = ''
as $$
declare
  v_child jsonb;
begin
  to_pos := p_start;
  if jsonb_typeof(p_node -> 'content') is distinct from 'array' then return; end if;
  for v_child in select value from jsonb_array_elements(p_node -> 'content') loop
    from_pos := to_pos;
    to_pos := from_pos + public.node_size(v_child);
    if v_child ->> 'type' in ('text', 'hardBreak') then
      node := v_child;
      return next;
    else
      return query select * from public.inline_nodes(v_child, from_pos + 1);
    end if;
  end loop;
end;
$$;

-- True if the steps mark exactly the words that carry this thread's mark in p_content. Postgres
-- can't apply steps, but other browsers will, so they mustn't do anything the content doesn't show.
create or replace function public.steps_add_comment(p_steps jsonb, p_content jsonb, p_id uuid)
returns boolean language plpgsql immutable set search_path = ''
as $$
declare
  v_mark jsonb := jsonb_build_object('type', 'comment', 'attrs', jsonb_build_object('id', p_id));
  v_covered int4multirange;
begin
  if exists (
    select 1 from jsonb_array_elements(p_steps) as s
    where s - '{from,to}'::text[] is distinct from jsonb_build_object('stepType', 'addMark', 'mark', v_mark)
       or jsonb_typeof(s -> 'from') is distinct from 'number' or jsonb_typeof(s -> 'to') is distinct from 'number'
  ) then return false; end if;
  select range_agg(int4range((s ->> 'from')::integer, (s ->> 'to')::integer)) into v_covered from jsonb_array_elements(p_steps) as s;
  return coalesce(v_covered <@ int4range(0, public.node_size(p_content) - 1), false) and not exists (
    select 1 from public.inline_nodes(p_content) as n
    where case when coalesce(n.node -> 'marks' @> jsonb_build_array(v_mark), false)
      then not v_covered @> int4range(n.from_pos, n.to_pos)
      else v_covered && int4range(n.from_pos, n.to_pos) end);
exception when data_exception then return false; -- not a list, or not whole numbers in order
end;
$$;

-- True if the steps only add or remove comment and suggestion marks, so the paper reads the same.
create or replace function public.is_annotation(p_steps jsonb)
returns boolean language sql immutable set search_path = ''
as $$
  select bool_and(coalesce(s ->> 'stepType' in ('addMark', 'removeMark')
                           and s -> 'mark' ->> 'type' in ('comment', 'suggestion'), false))
  from jsonb_array_elements(p_steps) as s;
$$;

-- The one place that appends to section_steps. Callers have locked the row and checked the role and
-- the version. Returns the new version.
create or replace function public.append_section_steps(
  p_section public.sections, p_client_id text, p_steps jsonb, p_content jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_step jsonb;
  v_version integer := p_section.version;
  v_hash text := p_section.steps_hash;
  v_words integer;
  v_annotation boolean;
  v_status public.section_status := p_section.status;
begin
  if jsonb_typeof(p_steps) is distinct from 'array' or jsonb_array_length(p_steps) not between 1 and 500
     or p_content ->> 'type' is distinct from 'doc'
     or octet_length(p_content::text) > 2000000 or octet_length(p_steps::text) > 2000000 then
    raise exception 'that edit is not valid or is too large' using errcode = 'check_violation';
  end if;

  for v_step in select value from jsonb_array_elements(p_steps) loop
    if jsonb_typeof(v_step -> 'stepType') is distinct from 'string' then
      raise exception 'that edit is not valid or is too large' using errcode = 'check_violation';
    end if;
    v_version := v_version + 1;
    insert into public.section_steps (section_id, project_id, version, step, client_id, author_id)
    values (p_section.id, p_section.project_id, v_version, v_step, p_client_id, v_uid);
    v_hash := encode(extensions.digest(
      concat_ws('|', v_hash, p_section.id::text, v_version::text, v_uid::text, v_step::text), 'sha256'), 'hex');
  end loop;

  v_words := public.count_words(p_content);
  -- A comment isn't an edit: it leaves the status and "last edited" alone. Everything else must be the same.
  v_annotation := public.is_annotation(p_steps);
  if v_annotation then
    v_annotation := public.without_anchors(p_content) = public.without_anchors(p_section.content);
  end if;
  -- An approval covers the text the professor read, so any later edit reopens the section.
  if not v_annotation and v_status in ('not_started', 'approved') then v_status := 'drafting'; end if;

  update public.sections
  set content = p_content, version = v_version, steps_hash = v_hash, word_count = v_words, status = v_status,
      last_edited_at = case when v_annotation then last_edited_at else now() end,
      last_edited_by = case when v_annotation then last_edited_by else v_uid end
  where id = p_section.id;

  -- Every step is kept above. The log gets one entry per person and section every 15 minutes, so
  -- the timeline stays readable; steps_hash ties the entry to the steps.
  -- A professor changes the words only by approving a suggestion, which has its own entry.
  if not v_annotation and public.has_project_role(p_section.project_id, 'student') and not exists (
    select 1 from public.activity_log
    where project_id = p_section.project_id and entity_id = p_section.id::text
      and event_type = 'section.edited' and actor_id = v_uid
      and created_at > now() - interval '15 minutes'
  ) then
    perform public.log_activity(p_section.project_id, 'section.edited', 'section', p_section.id::text,
      jsonb_build_object('title', p_section.title, 'version', v_version, 'word_count', v_words, 'steps_hash', v_hash,
                         'content_hash', public.content_hash(p_content)));
  end if;
  if v_status <> p_section.status then
    perform public.log_activity(p_section.project_id, 'section.status_changed', 'section', p_section.id::text,
      jsonb_build_object('title', p_section.title, 'from', p_section.status, 'to', v_status, 'reason', 'edited',
                         'version', v_version, 'word_count', v_words, 'steps_hash', v_hash,
                         'content_hash', public.content_hash(p_content)));
  end if;

  -- Large edits are announced without their steps; browsers then fetch them.
  perform public.broadcast_project(p_section.project_id, 'steps', jsonb_build_object(
    'section_id', p_section.id, 'base_version', p_section.version, 'version', v_version,
    'client_id', p_client_id, 'word_count', v_words, 'status', v_status,
    'last_edited_at', case when v_annotation then p_section.last_edited_at else now() end,
    'steps', case when octet_length(p_steps::text) <= 100000 then p_steps end));

  return v_version;
end;
$$;

-- Same behaviour as Feature 2, now through append_section_steps().
create or replace function public.save_section_steps(
  p_section_id uuid, p_base_version integer, p_client_id text, p_steps jsonb, p_content jsonb
)
returns jsonb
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
    raise exception 'only a student on this project can edit the paper' using errcode = 'insufficient_privilege';
  end if;
  if p_base_version is distinct from v_section.version then
    return jsonb_build_object('status', 'conflict', 'version', v_section.version);
  end if;
  return jsonb_build_object('status', 'saved',
    'version', public.append_section_steps(v_section, p_client_id, p_steps, p_content));
end;
$$;

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

-- Opens a thread and anchors it. Any member may comment. p_steps may only add this thread's mark.
-- Answers like save_section_steps(); safe to repeat with the same p_thread_id after a lost reply.
create or replace function public.open_comment_thread(
  p_thread_id uuid, p_section_id uuid, p_base_version integer, p_client_id text,
  p_steps jsonb, p_content jsonb, p_body text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_section public.sections;
  v_body text := public.trim_text(p_body);
  v_quote text;
  v_version integer;
begin
  select * into v_section from public.sections where id = p_section_id for update;
  if not found or not public.is_project_member(v_section.project_id) then
    raise exception 'section not found' using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from public.comment_threads
             where id = p_thread_id and section_id = p_section_id and created_by = auth.uid()) then
    return jsonb_build_object('status', 'saved', 'version', v_section.version);
  end if;
  if char_length(v_body) not between 1 and 5000 then
    raise exception 'a comment must be 1 to 5,000 characters' using errcode = 'check_violation';
  end if;
  if p_base_version is distinct from v_section.version then
    return jsonb_build_object('status', 'conflict', 'version', v_section.version);
  end if;

  v_quote := public.marked_text(p_content, 'comment', p_thread_id);
  if p_thread_id is null or not public.steps_add_comment(p_steps, p_content, p_thread_id)
     or public.trim_text(v_quote) = ''
     or public.without_anchors(p_content, p_thread_id) is distinct from public.without_anchors(v_section.content, p_thread_id) then
    raise exception 'select some text to comment on' using errcode = 'check_violation';
  end if;
  if char_length(v_quote) > 5000 then
    raise exception 'select a shorter passage to comment on' using errcode = 'check_violation';
  end if;

  v_version := public.append_section_steps(v_section, p_client_id, p_steps, p_content);
  insert into public.comment_threads (id, project_id, section_id, quoted_text, created_by)
  values (p_thread_id, v_section.project_id, p_section_id, v_quote, auth.uid());
  insert into public.comments (thread_id, project_id, author_id, body)
  values (p_thread_id, v_section.project_id, auth.uid(), v_body);

  perform public.log_activity(v_section.project_id, 'comment.thread_opened', 'comment_thread', p_thread_id::text,
    jsonb_build_object('section_id', p_section_id, 'section', v_section.title, 'quoted_text', v_quote, 'body', v_body));
  perform public.broadcast_project(v_section.project_id, 'comments',
    jsonb_build_object('thread_id', p_thread_id, 'section_id', p_section_id));
  return jsonb_build_object('status', 'saved', 'version', v_version);
end;
$$;

create or replace function public.reply_to_thread(p_thread_id uuid, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_thread public.comment_threads;
  v_body text := public.trim_text(p_body);
  v_id uuid;
begin
  select * into v_thread from public.comment_threads where id = p_thread_id for update;
  if not found or not public.is_project_member(v_thread.project_id) then
    raise exception 'comment not found' using errcode = 'insufficient_privilege';
  end if;
  if char_length(v_body) not between 1 and 5000 then
    raise exception 'a comment must be 1 to 5,000 characters' using errcode = 'check_violation';
  end if;
  if v_thread.resolved_at is not null then
    raise exception 'reopen this thread to reply' using errcode = 'check_violation';
  end if;

  insert into public.comments (thread_id, project_id, author_id, body)
  values (p_thread_id, v_thread.project_id, auth.uid(), v_body)
  returning id into v_id;

  perform public.log_activity(v_thread.project_id, 'comment.replied', 'comment_thread', p_thread_id::text,
    jsonb_build_object('section_id', v_thread.section_id, 'comment_id', v_id, 'body', v_body));
  perform public.broadcast_project(v_thread.project_id, 'comments',
    jsonb_build_object('thread_id', p_thread_id, 'section_id', v_thread.section_id));
  return v_id;
end;
$$;

create or replace function public.set_thread_resolved(p_thread_id uuid, p_resolved boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_thread public.comment_threads;
begin
  select * into v_thread from public.comment_threads where id = p_thread_id for update;
  if not found or not public.is_project_member(v_thread.project_id) then
    raise exception 'comment not found' using errcode = 'insufficient_privilege';
  end if;
  if p_resolved is null or p_resolved = (v_thread.resolved_at is not null) then return; end if;

  update public.comment_threads
  set resolved_at = case when p_resolved then now() end, resolved_by = case when p_resolved then auth.uid() end
  where id = p_thread_id;

  perform public.log_activity(v_thread.project_id,
    case when p_resolved then 'comment.resolved' else 'comment.reopened' end, 'comment_thread', p_thread_id::text,
    jsonb_build_object('section_id', v_thread.section_id, 'quoted_text', v_thread.quoted_text));
  perform public.broadcast_project(v_thread.project_id, 'comments',
    jsonb_build_object('thread_id', p_thread_id, 'section_id', v_thread.section_id));
end;
$$;

-- Read up to the newest comment there is, not up to now: a reply that is still being saved has an
-- earlier time, and would never count as unread. (Replies to a thread are saved one at a time.)
-- Not logged: what someone has looked at is theirs, and would bury the project's record.
create or replace function public.mark_thread_read(p_thread_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.comment_threads t
                 where t.id = p_thread_id and public.is_project_member(t.project_id)) then
    raise exception 'comment not found' using errcode = 'insufficient_privilege';
  end if;
  insert into public.comment_reads (thread_id, user_id, read_at)
  select p_thread_id, auth.uid(), max(c.created_at) from public.comments c where c.thread_id = p_thread_id
  on conflict (thread_id, user_id) do update set read_at = greatest(comment_reads.read_at, excluded.read_at);
end;
$$;

-- Comments by other people that the caller hasn't seen, across their projects.
create or replace function public.unread_comments()
returns table (project_id uuid, section_id uuid, thread_id uuid, unread integer)
language sql
stable
security definer
set search_path = ''
as $$
  select t.project_id, t.section_id, t.id, count(*)::integer
  from public.project_members m
  join public.comment_threads t on t.project_id = m.project_id
  join public.comments c on c.thread_id = t.id and c.author_id <> m.user_id
  left join public.comment_reads r on r.thread_id = t.id and r.user_id = m.user_id
  where m.user_id = auth.uid() and (r.read_at is null or c.created_at > r.read_at)
  group by t.project_id, t.section_id, t.id;
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security and privileges
-- ---------------------------------------------------------------------------

alter table public.comment_threads enable row level security;
alter table public.comments        enable row level security;
alter table public.comment_reads   enable row level security;

create policy comment_threads_select on public.comment_threads for select to authenticated
  using (public.is_project_member(project_id));
create policy comments_select on public.comments for select to authenticated
  using (public.is_project_member(project_id));
create policy comment_reads_select on public.comment_reads for select to authenticated
  using (user_id = auth.uid());

revoke all on public.comment_threads, public.comments, public.comment_reads from anon, authenticated;
grant select on public.comment_threads, public.comments, public.comment_reads to authenticated;

revoke execute on function public.content_text(jsonb), public.marked_text(jsonb, text, uuid),
  public.node_size(jsonb), public.inline_nodes(jsonb, integer), public.steps_add_comment(jsonb, jsonb, uuid),
  public.without_anchors(jsonb, uuid), public.is_annotation(jsonb), public.append_section_steps(public.sections, text, jsonb, jsonb),
  public.open_comment_thread(uuid, uuid, integer, text, jsonb, jsonb, text), public.reply_to_thread(uuid, text),
  public.set_thread_resolved(uuid, boolean), public.mark_thread_read(uuid), public.unread_comments()
  from public, anon, authenticated;
grant execute on function public.open_comment_thread(uuid, uuid, integer, text, jsonb, jsonb, text),
  public.reply_to_thread(uuid, text), public.set_thread_resolved(uuid, boolean),
  public.mark_thread_read(uuid), public.unread_comments()
  to authenticated;
