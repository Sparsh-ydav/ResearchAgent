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

-- The document's words without those under one mark, with a placeholder where they were.
create or replace function public.text_around_mark(p_content jsonb, p_mark text, p_id uuid)
returns text language sql immutable set search_path = ''
as $$
  select coalesce(string_agg(l.line, E'\n' order by l.i), '')
  from (
    select b.i, regexp_replace((
      select string_agg(
        case when child.node -> 'marks' @> jsonb_build_array(jsonb_build_object('type', p_mark, 'attrs', jsonb_build_object('id', p_id)))
          then E'\x01' else coalesce(child.node ->> 'text', ' ') end, '' order by child.i)
      from jsonb_array_elements(b.block -> 'content') with ordinality as child (node, i)
    ), E'\x01+', E'\x01', 'g') as line
    from jsonb_path_query(p_content, 'strict $.** ? (@.type() == "object" && exists (@.content[*] ? (@.type == "text")))')
      with ordinality as b (block, i)
  ) l;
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
  if p_request_id is null or p_kind is null or public.marked_text(v_section.content, 'suggestion', p_request_id) <> p_original then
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
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'only the server can record a suggestion' using errcode = 'insufficient_privilege';
  end if;
  select * into v_request from public.ai_requests where id = p_request_id;
  if not found then
    raise exception 'suggestion not found' using errcode = 'no_data_found';
  end if;

  insert into public.ai_suggestions (id, project_id, section_id, kind, original, suggested, model, prompt_version, requested_by)
  values (v_request.id, v_request.project_id, v_request.section_id, v_request.kind, v_request.original,
          public.trim_text(p_suggested), p_model, p_prompt_version, v_request.requested_by);

  perform public.log_activity(v_request.project_id, 'suggestion.created', 'suggestion', v_request.id::text,
    jsonb_build_object('requested_by', v_request.requested_by, 'kind', v_request.kind, 'original', v_request.original,
                       'suggested', public.trim_text(p_suggested), 'model', p_model, 'prompt_version', p_prompt_version));
  perform public.broadcast_project(v_request.project_id, 'suggestions',
    jsonb_build_object('suggestion_id', v_request.id, 'section_id', v_request.section_id));
end;
$$;

-- Approving needs the edit itself (p_base_version, p_client_id, p_steps, p_content); rejecting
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
    if public.marked_text(v_section.content, 'suggestion', p_suggestion_id) <> v_suggestion.original then
      return jsonb_build_object('status', 'text_changed', 'version', v_section.version);
    end if;
    if p_base_version is distinct from v_section.version then
      return jsonb_build_object('status', 'conflict', 'version', v_section.version);
    end if;
    if public.marked_text(p_content, 'suggestion', p_suggestion_id) is distinct from v_suggestion.suggested
       or public.text_around_mark(p_content, 'suggestion', p_suggestion_id)
          is distinct from public.text_around_mark(v_section.content, 'suggestion', p_suggestion_id) then
      raise exception 'that edit is not the approved suggestion' using errcode = 'check_violation';
    end if;
    v_version := public.append_section_steps(v_section, p_client_id, p_steps, p_content);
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
  public.request_ai_suggestion(uuid, uuid, public.suggestion_kind, text),
  public.record_ai_suggestion(uuid, text, text, text),
  public.decide_ai_suggestion(uuid, public.suggestion_decision, text, integer, text, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.request_ai_suggestion(uuid, uuid, public.suggestion_kind, text),
  public.decide_ai_suggestion(uuid, public.suggestion_decision, text, integer, text, jsonb, jsonb)
  to authenticated;
grant execute on function public.record_ai_suggestion(uuid, text, text, text) to service_role;
