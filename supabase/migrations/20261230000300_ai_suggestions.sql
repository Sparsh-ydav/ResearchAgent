-- Feature 4: AI suggestions that a professor must approve.
--
--   1. request_ai_suggestion()  the student asks. Checks the role, that they signed in by email, and
--                               the hourly limit, before any money is spent.
--   2. The app's server calls the model.
--   3. record_ai_suggestion()   the server stores the answer with its secret key. Browsers can't call
--                               this, so nobody can pass off their own words as the model's, or the
--                               reverse.
--   4. decide_ai_suggestion()   the professor approves or rejects. Approving puts exactly the
--                               suggested words in place of exactly the original ones, or nothing.
--
-- The passage is anchored by a 'suggestion' mark carrying the request's id, like a comment.
-- All three tables are append-only: every request, answer and outcome is kept.

create type public.suggestion_kind     as enum ('clarity', 'grammar', 'tighten');
create type public.suggestion_decision as enum ('approved', 'rejected');

create table public.ai_requests (
  id           uuid primary key, -- chosen by the browser, because the mark carries it
  project_id   uuid not null references public.projects (id) on delete restrict,
  section_id   uuid not null references public.sections (id) on delete restrict,
  kind         public.suggestion_kind not null,
  original     text not null check (char_length(original) between 1 and 4000),
  requested_by uuid not null references public.users (id),
  created_at   timestamptz not null default clock_timestamp()
);
create index ai_requests_limit_idx on public.ai_requests (requested_by, created_at);
create index ai_requests_project_idx on public.ai_requests (project_id, created_at);

create table public.ai_suggestions (
  id             uuid primary key references public.ai_requests (id) on delete restrict,
  project_id     uuid not null references public.projects (id) on delete restrict,
  section_id     uuid not null references public.sections (id) on delete restrict,
  kind           public.suggestion_kind not null,
  original       text not null,
  suggested      text not null check (char_length(suggested) between 1 and 8000),
  model          text not null check (char_length(model) between 1 and 200),
  prompt_version text not null check (char_length(prompt_version) between 1 and 100),
  requested_by   uuid not null references public.users (id),
  created_at     timestamptz not null default clock_timestamp()
);
create index ai_suggestions_project_idx on public.ai_suggestions (project_id, created_at);
create index ai_suggestions_section_idx on public.ai_suggestions (section_id, created_at);

create table public.ai_suggestion_decisions (
  suggestion_id uuid primary key references public.ai_suggestions (id) on delete restrict, -- one, final
  project_id    uuid not null references public.projects (id) on delete restrict,
  decision      public.suggestion_decision not null,
  note          text not null default '' check (char_length(note) <= 2000),
  decided_by    uuid not null references public.users (id),
  decided_at    timestamptz not null default clock_timestamp()
);
create index ai_suggestion_decisions_project_idx on public.ai_suggestion_decisions (project_id);

create trigger ai_requests_no_update_delete before update or delete on public.ai_requests
  for each row execute function public.prevent_mutation();
create trigger ai_requests_no_truncate before truncate on public.ai_requests
  for each statement execute function public.prevent_mutation();
create trigger ai_suggestions_no_update_delete before update or delete on public.ai_suggestions
  for each row execute function public.prevent_mutation();
create trigger ai_suggestions_no_truncate before truncate on public.ai_suggestions
  for each statement execute function public.prevent_mutation();
create trigger ai_suggestion_decisions_no_update_delete before update or delete on public.ai_suggestion_decisions
  for each row execute function public.prevent_mutation();
create trigger ai_suggestion_decisions_no_truncate before truncate on public.ai_suggestion_decisions
  for each statement execute function public.prevent_mutation();

-- The document (as text) with a placeholder where a mark's passage was. Two versions of a document
-- that differ only in that passage become equal. Defaults of null are ignored.
create or replace function public.text_around_mark(p_content jsonb, p_mark text, p_id uuid)
returns text language plpgsql immutable set search_path = ''
as $$
declare
  v_mark jsonb := jsonb_build_array(jsonb_build_object('type', p_mark, 'attrs', jsonb_build_object('id', p_id)));
  v_child jsonb;
  v_content jsonb[] := '{}';
  v_inside boolean := false; -- the previous child was part of the passage
begin
  if jsonb_typeof(p_content -> 'content') = 'array' then
    for v_child in select value from jsonb_array_elements(p_content -> 'content') loop
      if coalesce(v_child -> 'marks' @> v_mark, false) then
        if not v_inside then v_content := v_content || '"passage"'::jsonb; end if;
        v_inside := true;
      else
        v_content := v_content || public.text_around_mark(v_child, p_mark, p_id)::jsonb;
        v_inside := false;
      end if;
    end loop;
    p_content := jsonb_set(p_content, '{content}', to_jsonb(v_content));
  end if;
  return jsonb_strip_nulls(p_content)::text;
end;
$$;

-- Every kind of mark (bold, a link, a comment) on the words that carry one mark.
create or replace function public.marks_on_passage(p_content jsonb, p_mark text, p_id uuid)
returns setof jsonb language sql immutable set search_path = ''
as $$
  select distinct jsonb_strip_nulls(m.mark)
  from jsonb_path_query(p_content, 'strict $.** ? (@.type() == "object" && @.type == "text")') as t (node),
    jsonb_array_elements(t.node -> 'marks') as m (mark)
  where t.node -> 'marks' @> jsonb_build_array(jsonb_build_object('type', p_mark, 'attrs', jsonb_build_object('id', p_id)));
$$;

-- The words that carry a mark, with their ProseMirror positions, if they are one unbroken run of
-- text. No row if there are none, or if anything has been put in between.
create or replace function public.anchored_passage(p_content jsonb, p_mark text, p_id uuid)
returns table (from_pos integer, to_pos integer, words text, nodes jsonb)
language sql immutable set search_path = ''
as $$
  select min(n.from_pos), max(n.to_pos), string_agg(n.node ->> 'text', '' order by n.from_pos), jsonb_agg(n.node order by n.from_pos)
  from public.inline_nodes(p_content) as n
  where n.node -> 'marks' @> jsonb_build_array(jsonb_build_object('type', p_mark, 'attrs', jsonb_build_object('id', p_id)))
  having bool_and(n.node ->> 'type' = 'text') and max(n.to_pos) - min(n.from_pos) = sum(n.to_pos - n.from_pos);
$$;

-- True if the edit puts the suggested words in place of the passage and does nothing else. Postgres
-- can't apply steps, but other browsers will, so there is only one step it accepts: replace the
-- passage, from its first position to its last, with the pieces of text that p_content has there.
create or replace function public.is_approval(p_old jsonb, p_content jsonb, p_steps jsonb, p_id uuid, p_suggested text)
returns boolean language sql immutable set search_path = ''
as $$
  select coalesce((
    select new.words = p_suggested
      and p_steps = jsonb_build_array(jsonb_build_object('stepType', 'replace', 'from', old.from_pos, 'to', old.to_pos,
                                                         'slice', jsonb_build_object('content', new.nodes)))
      and public.text_around_mark(p_content, 'suggestion', p_id) = public.text_around_mark(p_old, 'suggestion', p_id)
      -- The new words can't bring formatting or links that the old ones didn't have.
      and not exists (select public.marks_on_passage(p_content, 'suggestion', p_id)
                      except select public.marks_on_passage(p_old, 'suggestion', p_id))
      and not exists (select 1 from jsonb_array_elements(new.nodes) as n where n - '{type,text,marks}'::text[] <> '{}')
    from public.anchored_passage(p_old, 'suggestion', p_id) as old, public.anchored_passage(p_content, 'suggestion', p_id) as new
  ), false);
$$;

create or replace function public.request_ai_suggestion(
  p_request_id uuid, p_section_id uuid, p_kind public.suggestion_kind, p_original text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_section public.sections;
begin
  select * into v_section from public.sections where id = p_section_id;
  if not found or not public.is_project_member(v_section.project_id) then
    raise exception 'section not found' using errcode = 'insufficient_privilege';
  end if;
  if not public.has_project_role(v_section.project_id, 'student') then
    raise exception 'only a student on this project can ask for suggestions' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from auth.users where id = v_uid and not is_anonymous and email_confirmed_at is not null) then
    raise exception 'sign in with your email to ask for suggestions' using errcode = 'insufficient_privilege';
  end if;
  if public.trim_text(p_original) = '' or char_length(p_original) > 4000 then
    raise exception 'select between 1 and 4,000 characters' using errcode = 'check_violation';
  end if;
  if p_request_id is null or p_kind is null
     or p_original is distinct from (select words from public.anchored_passage(v_section.content, 'suggestion', p_request_id)) then
    raise exception 'that text has changed, select it again' using errcode = 'check_violation';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('ai_requests:' || v_uid::text, 0)); -- count, then add
  if (select count(*) from public.ai_requests
      where requested_by = v_uid and created_at > clock_timestamp() - interval '1 hour') >= 20 then
    raise exception 'you have reached 20 suggestions this hour, try again later' using errcode = 'check_violation';
  end if;

  insert into public.ai_requests (id, project_id, section_id, kind, original, requested_by)
  values (p_request_id, v_section.project_id, p_section_id, p_kind, p_original, v_uid);

  perform public.log_activity(v_section.project_id, 'suggestion.requested', 'suggestion', p_request_id::text,
    jsonb_build_object('section_id', p_section_id, 'section', v_section.title, 'kind', p_kind, 'original', p_original));
end;
$$;

-- Server only (service role). The log names the student who asked, and says the model answered.
create or replace function public.record_ai_suggestion(
  p_request_id uuid, p_suggested text, p_model text, p_prompt_version text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.ai_requests;
  v_suggested text := public.trim_text(p_suggested);
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'only the server can record a suggestion' using errcode = 'insufficient_privilege';
  end if;
  select * into v_request from public.ai_requests where id = p_request_id;
  if not found then
    raise exception 'suggestion not found' using errcode = 'no_data_found';
  end if;
  -- Spaces at the ends of the selection stay, or approving would join it to the words beside it.
  if v_suggested <> '' then
    v_suggested := substring(v_request.original from '^\s*') || v_suggested || substring(v_request.original from '\s*$');
  end if;

  insert into public.ai_suggestions (id, project_id, section_id, kind, original, suggested, model, prompt_version, requested_by)
  values (v_request.id, v_request.project_id, v_request.section_id, v_request.kind, v_request.original,
          v_suggested, p_model, p_prompt_version, v_request.requested_by);

  perform public.log_activity(v_request.project_id, 'suggestion.created', 'suggestion', v_request.id::text,
    jsonb_build_object('requested_by', v_request.requested_by, 'kind', v_request.kind, 'original', v_request.original,
                       'suggested', v_suggested, 'model', p_model, 'prompt_version', p_prompt_version));
  perform public.broadcast_project(v_request.project_id, 'suggestions',
    jsonb_build_object('suggestion_id', v_request.id, 'section_id', v_request.section_id));
end;
$$;

-- append_versioned_steps() is in the next migration, with the version history it writes to.
-- Approving needs the edit itself (p_base_version, p_client_id, p_steps, p_content; see is_approval()); rejecting
-- doesn't. Returns {"status": "saved" | "conflict" | "text_changed", "version"}. On 'text_changed'
-- nothing is applied and the suggestion stays open.
create or replace function public.decide_ai_suggestion(
  p_suggestion_id uuid, p_decision public.suggestion_decision, p_note text,
  p_base_version integer default null, p_client_id text default null, p_steps jsonb default null, p_content jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_suggestion public.ai_suggestions;
  v_section public.sections;
  v_note text := public.trim_text(p_note);
  v_version integer;
begin
  select * into v_suggestion from public.ai_suggestions where id = p_suggestion_id;
  if not found or not public.is_project_member(v_suggestion.project_id) then
    raise exception 'suggestion not found' using errcode = 'insufficient_privilege';
  end if;
  if not public.has_project_role(v_suggestion.project_id, 'professor') then
    raise exception 'only a professor can decide on a suggestion' using errcode = 'insufficient_privilege';
  end if;
  if p_decision is null then
    raise exception 'choose approve or reject' using errcode = 'check_violation';
  end if;

  select * into v_section from public.sections where id = v_suggestion.section_id for update;
  if exists (select 1 from public.ai_suggestion_decisions where suggestion_id = p_suggestion_id) then
    raise exception 'this suggestion has already been decided' using errcode = 'unique_violation';
  end if;
  v_version := v_section.version;

  if p_decision = 'approved' then
    if v_suggestion.original is distinct from (select words from public.anchored_passage(v_section.content, 'suggestion', p_suggestion_id)) then
      return jsonb_build_object('status', 'text_changed', 'version', v_section.version);
    end if;
    if p_base_version is distinct from v_section.version then
      return jsonb_build_object('status', 'conflict', 'version', v_section.version);
    end if;
    if not public.is_approval(v_section.content, p_content, p_steps, p_suggestion_id, v_suggestion.suggested) then
      raise exception 'that edit is not the approved suggestion' using errcode = 'check_violation';
    end if;
    v_version := public.append_versioned_steps(v_section, p_client_id, p_steps, p_content);
  end if;

  insert into public.ai_suggestion_decisions (suggestion_id, project_id, decision, note, decided_by)
  values (p_suggestion_id, v_suggestion.project_id, p_decision, v_note, auth.uid());

  perform public.log_activity(v_suggestion.project_id, 'suggestion.' || p_decision::text, 'suggestion', p_suggestion_id::text,
    jsonb_build_object('section_id', v_section.id, 'section', v_section.title, 'original', v_suggestion.original,
                       'suggested', v_suggestion.suggested, 'note', v_note, 'version', v_version));
  perform public.broadcast_project(v_suggestion.project_id, 'suggestions',
    jsonb_build_object('suggestion_id', p_suggestion_id, 'section_id', v_section.id));
  return jsonb_build_object('status', 'saved', 'version', v_version);
end;
$$;

alter table public.ai_requests             enable row level security;
alter table public.ai_suggestions          enable row level security;
alter table public.ai_suggestion_decisions enable row level security;

create policy ai_requests_select on public.ai_requests for select to authenticated
  using (public.is_project_member(project_id));
create policy ai_suggestions_select on public.ai_suggestions for select to authenticated
  using (public.is_project_member(project_id));
create policy ai_suggestion_decisions_select on public.ai_suggestion_decisions for select to authenticated
  using (public.is_project_member(project_id));

revoke all on public.ai_requests, public.ai_suggestions, public.ai_suggestion_decisions from anon, authenticated;
grant select on public.ai_requests, public.ai_suggestions, public.ai_suggestion_decisions to authenticated;

revoke execute on function public.text_around_mark(jsonb, text, uuid),
  public.marks_on_passage(jsonb, text, uuid), public.anchored_passage(jsonb, text, uuid),
  public.is_approval(jsonb, jsonb, jsonb, uuid, text),
  public.request_ai_suggestion(uuid, uuid, public.suggestion_kind, text),
  public.record_ai_suggestion(uuid, text, text, text),
  public.decide_ai_suggestion(uuid, public.suggestion_decision, text, integer, text, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.request_ai_suggestion(uuid, uuid, public.suggestion_kind, text),
  public.decide_ai_suggestion(uuid, public.suggestion_decision, text, integer, text, jsonb, jsonb)
  to authenticated;
grant execute on function public.record_ai_suggestion(uuid, text, text, text) to service_role;
