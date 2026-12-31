-- Feature 4: AI suggestions, from the student's request to the professor's decision.
begin;
\ir setup.psql
select no_plan();

-- "Soil is really dry in summer." where "is really dry" is bold and may carry marks.
create function tests.with(p_text text, p_id uuid default tests.id('s1'), variadic p_marks jsonb[] default '{}') returns jsonb language sql as $$
  select tests.paper(tests.para(tests.words('Soil '), tests.words(p_text, variadic array[tests.mark('suggestion', p_id), '{"type": "bold"}'] || p_marks), tests.words(' in summer.')),
    '{"type": "paragraph"}')
$$;
create function tests.ask(p_id uuid, p_original text default 'is really dry') returns void language sql as
  $$ select public.request_ai_suggestion(p_id, tests.id('p_section'), 'tighten', p_original) $$;
-- The one step that turns "is really dry", at 6 to 19, into the words p_content has there.
create function tests.step_for(p_content jsonb) returns jsonb language sql as $$ select tests.replace_step(6, 19, p_content #> '{content,0,content,1}') $$;
create function tests.approve(p_content jsonb, p_steps jsonb default null, p_base integer default null, p_id uuid default tests.id('s1')) returns jsonb language sql as
  $$ select public.decide_ai_suggestion(p_id, 'approved', ' Good ', coalesce(p_base, (tests.section()).version), 'c', coalesce(p_steps, tests.step_for(p_content)), p_content) $$;
create function tests.marked_doc(p_id uuid) returns jsonb language sql as $$ select tests.with('is really dry', p_id) $$;
select tests.keep(k, gen_random_uuid()::text) from unnest(array['s1', 's2', 's3', 's4']) k;
select tests.write(tests.marked_doc(tests.id('s1')));

-- ---- asking
select throws_ok(format('select tests.ask(%L, %L)', id, original), '23514', message, 'refused: ' || label) from (values
  ('words that aren''t there', tests.id('s1'), 'is very dry', 'that text has changed, select it again'),
  ('a passage without a mark', tests.id('s2'), 'is really dry', 'that text has changed, select it again'),
  ('no id', null, 'is really dry', 'that text has changed, select it again'),
  ('nothing', tests.id('s1'), null, 'select between 1 and 4,000 characters'),
  ('spaces', tests.id('s1'), E' \u00a0', 'select between 1 and 4,000 characters'),
  ('a very long passage', tests.id('s1'), repeat('x', 4001), 'select between 1 and 4,000 characters')
) bad (label, id, original, message);
select throws_ok($$ select public.request_ai_suggestion(tests.id('s1'), tests.id('p_section'), null, 'is really dry') $$, '23514', null, 'refused: no kind');
select tests.sign_in('prof');
select throws_ok($$ select tests.ask(tests.id('s1')) $$, '42501', 'only a student on this project can ask for suggestions');

-- A guest, or someone whose address isn't confirmed, can't spend the site owner's money, even as a project's student.
select tests.as_owner();
insert into public.project_members (project_id, user_id, role) values (tests.id('p'), tests.id('guest'), 'student'), (tests.id('p'), tests.id('outsider'), 'student');
update auth.users set email_confirmed_at = null where id = tests.id('outsider');
select tests.sign_in('guest');
select throws_ok($$ select tests.ask(tests.id('s1')) $$, '42501', 'sign in with your email to ask for suggestions', 'a guest can''t ask');
select tests.sign_in('outsider');
select throws_ok($$ select tests.ask(tests.id('s1')) $$, '42501', 'sign in with your email to ask for suggestions', 'nor can someone with an unconfirmed address');

select tests.sign_in('student');
select lives_ok($$ select tests.ask(tests.id('s1')) $$, 'a signed-in student can ask');
select throws_ok($$ select tests.ask(tests.id('s1')) $$, '23505', null, 'once for each request');

-- ---- recording the answer
select throws_ok($$ select public.record_ai_suggestion(tests.id('s1'), 'is dry', 'm', 'v') $$, '42501', null, 'the student can''t record an answer');
select tests.sign_in('prof');
select throws_ok($$ select public.record_ai_suggestion(tests.id('s1'), 'is dry', 'm', 'v') $$, '42501', null, 'nor can the professor');
select throws_ok($$ select public.decide_ai_suggestion(tests.id('s1'), 'approved', '') $$, '42501', 'suggestion not found', 'and there is nothing to decide yet');
select tests.sign_in('server');
select throws_ok($$ select public.record_ai_suggestion(gen_random_uuid(), 'x', 'm', 'v') $$, 'P0002', 'suggestion not found', 'an answer needs a request');
select throws_ok(format('select public.record_ai_suggestion(tests.id(''s1''), %L, ''m'', ''v'')', t), '23514', null, 'an answer has words ' || n) from unnest(array['', E' \u200b', null]) with ordinality x (t, n);
select lives_ok($$ select public.record_ai_suggestion(tests.id('s1'), ' is dry ', 'model-1', 'tighten-v1') $$, 'the server records the answer');
select throws_ok($$ select public.record_ai_suggestion(tests.id('s1'), 'other', 'm', 'v') $$, '23505', null, 'once');
select tests.sign_in('student');
select results_eq($$ select kind::text, original, suggested, model, prompt_version, requested_by from public.ai_suggestions where id = tests.id('s1') $$,
  $$ values ('tighten', 'is really dry', 'is dry', 'model-1', 'tighten-v1', tests.id('student')) $$, 'with everything needed to explain it later');

-- ---- deciding
select throws_ok(format('select public.decide_ai_suggestion(tests.id(''s1''), %L, '''')', d), '42501', 'only a professor can decide on a suggestion', 'the student can''t have it ' || d)
from unnest(array['approved', 'rejected']) d;
select tests.sign_in('prof');
select throws_ok($$ select public.decide_ai_suggestion(tests.id('s1'), null, '') $$, '23514', 'choose approve or reject');
select throws_ok($$ select public.decide_ai_suggestion(tests.id('s1'), 'rejected', repeat('x', 2001)) $$, '23514', null, 'a note is at most 2,000 characters');
select is(tests.approve(tests.with('is dry'), p_base => 0), '{"status": "conflict", "version": 1}'::jsonb, 'an approval on an older version is a conflict');

select tests.as_owner();
create function tests.smuggle(p_label text, p_content jsonb, p_steps jsonb default null) returns text language sql as $$
  select throws_ok(format('select tests.approve(%L, %L)', p_content, p_steps), '23514', 'that edit is not the approved suggestion', 'refused: ' || p_label)
$$;
select tests.sign_in('prof');
select tests.smuggle(label, content) from (values
  ('other words', tests.with('is wet')),
  ('the original words', tests.with('is really dry')),
  ('extra words in the passage', tests.with('is dry and hot')),
  ('extra words beside it', replace(tests.with('is dry')::text, 'summer', 'summer and winter')::jsonb),
  ('a paragraph removed', tests.with('is dry') #- '{content,1}'),
  ('a paragraph added', tests.with('is dry') || jsonb_build_object('content', tests.with('is dry') -> 'content' || tests.para(tests.words('More')))),
  ('a heading instead', replace(tests.with('is dry')::text, 'paragraph', 'blockquote')::jsonb),
  ('a link added to the passage', tests.with('is dry', tests.id('s1'), '{"type": "link", "attrs": {"href": "https://evil.test"}}')),
  ('the mark dropped', tests.doc('Soil is dry in summer.')),
  ('null', null)
) bad (label, content);
select tests.smuggle('steps: ' || label, tests.with('is dry'), steps) from (values
  ('other words', tests.step_for(tests.with('is wet'))),
  ('the words without their marks', tests.replace_step(6, 19, tests.words('is dry'))),
  ('the words with a link', tests.step_for(tests.with('is dry', tests.id('s1'), '{"type": "link", "attrs": {"href": "https://evil.test"}}'))),
  ('the right step twice', tests.step_for(tests.with('is dry')) || tests.step_for(tests.with('is dry'))),
  ('deleting another sentence too', tests.step_for(tests.with('is dry')) || '[{"stepType": "replace", "from": 1, "to": 5}]'),
  ('adding a link too', tests.step_for(tests.with('is dry')) || '[{"stepType": "addMark", "mark": {"type": "link", "attrs": {"href": "https://evil.test"}}, "from": 1, "to": 5}]'),
  ('repeating a suggested word elsewhere', tests.step_for(tests.with('is dry')) || tests.replace_step(1, 1, tests.words('dry'))),
  ('replacing less', jsonb_set(tests.step_for(tests.with('is dry')), '{0,to}', '18')),
  ('replacing more', jsonb_set(tests.step_for(tests.with('is dry')), '{0,from}', '1')),
  ('replacing nothing', jsonb_set(tests.step_for(tests.with('is dry')), '{0,to}', '6')),
  ('only a mark', tests.mark_step('suggestion', tests.id('s1'))),
  ('an open slice', jsonb_set(tests.step_for(tests.with('is dry')), '{0,slice,openStart}', '1')),
  ('something extra', jsonb_set(tests.step_for(tests.with('is dry')), '{0,structure}', 'true')),
  ('a whole paragraph', tests.replace_step(6, 19, tests.para(tests.words('is dry')))),
  ('an unknown kind', '[{"stepType": "replaceAround"}]'),
  ('none', '[]'),
  ('not a list', '{}')
) bad (label, steps);
select is((tests.section()).version, 1, 'nothing refused leaves a trace');

-- Rejecting needs no edit.
select tests.write(tests.paper(tests.para(tests.words('One', tests.mark('suggestion', tests.id('s2'))), tests.words(' and '), tests.words('is really dry', tests.mark('suggestion', tests.id('s1'))), tests.words(' '),
  tests.words(' gap ', tests.mark('suggestion', tests.id('s3'))), tests.words('end'))));
select tests.ask(tests.id('s2'), 'One');
select tests.ask(tests.id('s3'), ' gap ');
select tests.sign_in('server');
select public.record_ai_suggestion(tests.id('s2'), 'A', 'm', 'v'), public.record_ai_suggestion(tests.id('s3'), 'hole', 'm', 'v');
select tests.sign_in('prof');
select is((select suggested from public.ai_suggestions where id = tests.id('s3')), ' hole ', 'spaces selected at the ends stay, so words don''t run together');
select is(public.decide_ai_suggestion(tests.id('s2'), 'rejected', ' Keep it '), '{"status": "saved", "version": 2}'::jsonb, 'a professor can reject');
select results_eq($$ select decision::text, note, decided_by from public.ai_suggestion_decisions where suggestion_id = tests.id('s2') $$, $$ values ('rejected', 'Keep it', tests.id('prof')) $$, 'with a note');
select throws_ok(format('select public.decide_ai_suggestion(tests.id(''s2''), %L, '''')', d), '23505', 'this suggestion has already been decided', 'a decision is final: ' || d) from unnest(array['approved', 'rejected']) d;
select is((tests.section()).version, 2, 'and the paper is untouched');

-- The text changed since.
select tests.write(tests.with('is so dry'));
select tests.sign_in('prof');
select is(tests.approve(tests.with('is dry')), '{"status": "text_changed", "version": 3}'::jsonb, 'changed text is reported, not overwritten');
select results_eq($$ select version, content from tests.section() $$, $$ values (3, tests.with('is so dry')) $$, 'nothing is applied');
select is_empty($$ select 1 from public.ai_suggestion_decisions where suggestion_id = tests.id('s1') $$, 'and the suggestion stays open');
select tests.write(tests.doc('Gone.'));
select tests.sign_in('prof');
select is(tests.approve(tests.with('is dry')) ->> 'status', 'text_changed', 'the same if the text is gone');

-- Anything put inside the passage changes it, even without the mark; so does splitting the paragraph.
select tests.as_owner();
select tests.keep('m', tests.mark('suggestion', tests.id('s1'))::text);
create function tests.pieces(variadic p_between jsonb[]) returns jsonb language sql as $$
  select tests.paper(tests.para(variadic array[tests.words('is really', tests.val('m')::jsonb)] || p_between || tests.words(' dry', tests.val('m')::jsonb)))
$$;
create function tests.interrupted(p_label text, p_content jsonb) returns setof text language plpgsql as $$
begin
  perform tests.write(p_content);
  return next throws_ok(format('select public.request_ai_suggestion(%L, tests.id(''p_section''), ''clarity'', ''is really dry'')', tests.val('s1')), '23514',
    'that text has changed, select it again', 'can''t ask about a passage with ' || p_label);
  perform tests.sign_in('prof');
  return next is(tests.approve(tests.with('is dry')) ->> 'status', 'text_changed', 'can''t approve over a passage with ' || p_label);
end $$;
select tests.interrupted(label, content) from (values
  ('a word put in', tests.pieces(tests.words(' never'))),
  ('a line break put in', tests.pieces('{"type": "hardBreak"}')),
  ('a marked line break put in', tests.pieces(jsonb_build_object('type', 'hardBreak', 'marks', jsonb_build_array(tests.val('m')::jsonb)))),
  ('its paragraph split', tests.paper(tests.para(tests.words('is really', tests.val('m')::jsonb)), tests.para(tests.words(' dry', tests.val('m')::jsonb))))
) changed (label, content);

-- Approving. A comment on part of the passage splits it in two.
select tests.write(tests.paper(
  tests.para(tests.words('Soil '), tests.words('is really ', tests.mark('suggestion', tests.id('s1')), '{"type": "bold"}'), tests.words('dry', tests.mark('suggestion', tests.id('s1'))), tests.words(' in summer.')),
  '{"type": "paragraph"}'));
select tests.sign_in('prof');
select is(tests.approve(tests.with('is dry')), '{"status": "saved", "version": 10}'::jsonb, 'a professor can approve the exact suggestion');
select results_eq($$ select content, last_edited_by, word_count from tests.section() $$, $$ values (tests.with('is dry'), tests.id('prof'), 5) $$, 'and it is in the paper');
select results_eq($$ select event_type, payload ->> 'note' from public.activity_log where entity_id = tests.val('s1') order by id $$,
  $$ values ('suggestion.requested', null), ('suggestion.created', null), ('suggestion.approved', 'Good') $$, 'every stage is logged');
select is_empty($$ select 1 from public.activity_log where event_type = 'section.edited' and actor_id = tests.id('prof') $$, 'approving isn''t logged as the professor writing');
select is((select payload ->> 'requested_by' from public.activity_log where entity_id = tests.val('s1') and event_type = 'suggestion.created'), tests.val('student'), 'the answer names who asked');

-- The passage is found wherever it is, counting as ProseMirror does: emoji, lists, quotes, breaks.
select tests.as_owner();
create function tests.deep(p_words jsonb) returns jsonb language sql as $$
  select tests.paper('{"type": "heading", "attrs": {"level": 2}, "content": [{"type": "text", "text": "Café 🧪"}]}', '{"type": "paragraph"}',
    '{"type": "blockquote", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "a"}, {"type": "hardBreak"}, {"type": "text", "text": "👩‍👩‍👧"}]}]}',
    jsonb_set('{"type": "bulletList", "content": [{"type": "listItem", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "one"}]},
      {"type": "orderedList", "attrs": {"start": 1}, "content": [{"type": "listItem", "content": [null]}]}]}]}',
      '{content,0,content,1,content,0,content,0}', tests.para(tests.words('漢 '), p_words, tests.words(' end'))))
$$;
create function tests.deep_words(p_text text) returns jsonb language sql as $$ select tests.words(p_text, tests.mark('suggestion', tests.id('s4'))) $$;
select results_eq($$ select from_pos, to_pos, words from public.anchored_passage(tests.deep(tests.deep_words('🧪 test')), 'suggestion', tests.id('s4')) $$,
  $$ values (37, 44, '🧪 test') $$, 'a passage deep in the document');
select is(public.is_approval(tests.deep(tests.deep_words('🧪 test')), tests.deep(tests.deep_words('trial')), tests.replace_step(f, t, tests.deep_words('trial')), tests.id('s4'), 'trial'),
  (f, t) = (37, 44), format('replacing %s to %s', f, t))
from (values (37, 44), (36, 43), (37, 43), (36, 44), (38, 44)) other (f, t);

-- ---- 20 an hour for each person, across projects
select tests.as_owner();
insert into public.ai_requests (id, project_id, section_id, kind, original, requested_by, created_at)
select gen_random_uuid(), tests.id('q'), tests.id('q_section'), 'clarity', 'x', tests.id('student'), clock_timestamp() - interval '59 minutes' from generate_series(1, 16);
insert into public.ai_requests (id, project_id, section_id, kind, original, requested_by, created_at)
select gen_random_uuid(), tests.id('p'), tests.id('p_section'), 'clarity', 'x', who, clock_timestamp() - age
from (values (tests.id('student'), interval '61 minutes'), (tests.id('other_student'), interval '1 minute')) other (who, age), generate_series(1, 30);
select tests.write(tests.marked_doc(tests.id('s4')));
select lives_ok($$ select tests.ask(tests.id('s4')) $$, 'the 20th request in an hour is allowed');
select tests.keep('s5', gen_random_uuid()::text);
select tests.write(tests.marked_doc(tests.id('s5')));
select throws_ok($$ select tests.ask(tests.id('s5')) $$, '23514', 'you have reached 20 suggestions this hour, try again later', 'the 21st isn''t');

select tests.as_owner();
select * from finish();
rollback;
