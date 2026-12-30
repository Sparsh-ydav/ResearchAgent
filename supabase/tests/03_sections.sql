-- Feature 2: adding, moving, editing and approving sections.
begin;
\ir setup.psql
select no_plan();

create function tests.titles() returns text language sql as
  $$ select string_agg(title, ',' order by position) from public.sections where project_id = tests.id('p') $$;
create function tests.section() returns public.sections language sql as
  $$ select * from public.sections where id = tests.id('p_section') $$;
create function tests.save(p_base integer, p_text text, p_steps integer default 1) returns jsonb language sql as
  $$ select public.save_section_steps(tests.id('p_section'), p_base, 'client-1', tests.steps(p_steps), tests.doc(p_text)) $$;
create function tests.set_status(p_status public.section_status, p_version integer) returns void language sql as
  $$ select public.set_section_status(tests.id('p_section'), p_status, p_version) $$;

create function tests.order_g() returns text language sql as
  $$ select string_agg(left(title, 3), ' ' order by position) || ' | ' || string_agg(position::text, '' order by position) from public.sections where project_id = tests.id('g') $$;
create function tests.move(p_title text, p_to integer) returns text language plpgsql as $$
begin
  perform public.move_section((select id from public.sections where project_id = tests.id('g') and title = p_title), p_to);
  return tests.order_g();
end $$;

-- ---- adding
select tests.sign_in('student');
select tests.keep('extra', public.add_section(tests.id('p'), E'\u00a0 Ethics\u200b\t')::text);
select results_eq($$ select title, position from public.sections where id = tests.id('extra') $$, $$ values ('Ethics', 9) $$,
  'a student can add a section; it goes last, trimmed');
select throws_ok(format('select public.add_section(tests.id(''p''), %L)', blank), '23514', 'a section title must be 1 to 120 characters', 'blank title ' || n)
from unnest(array[null, '', '   ', E'\t\n', E'\u00a0', E'\u200b\u200d', E'\u3000\ufeff', repeat('x', 121)]) with ordinality as t (blank, n);
select lives_ok($$ select public.add_section(tests.id('p'), repeat('é', 120)) $$, '120 characters fit, whatever the bytes');
select tests.sign_in('prof');
select lives_ok($$ select public.add_section(tests.id('p'), 'Appendix') $$, 'a professor can add a section');
select lives_ok(format('select public.add_section(tests.id(''p''), ''S%s'')', i), 'section ' || i) from generate_series(12, 50) i;
select throws_ok($$ select public.add_section(tests.id('p'), 'One more') $$, '23514', 'a project can have at most 50 sections');

-- ---- moving (project g keeps this short: the eight standard sections)
select tests.sign_in('guest');
select tests.keep('g', public.create_project('G', '', null, 'apa')::text);
select is(tests.move('Results', 2), 'Abs Res Int Lit Met Dis Con Ref | 12345678', 'move up');
select is(tests.move('Results', 5), 'Abs Int Lit Met Res Dis Con Ref | 12345678', 'move down');
select is(tests.move('References', -3), 'Ref Abs Int Lit Met Res Dis Con | 12345678', 'a position before the first means first');
select is(tests.move('References', 99), 'Abs Int Lit Met Res Dis Con Ref | 12345678', 'a position after the last means last');
select tests.keep('log', (select count(*)::text from public.activity_log where project_id = tests.id('g')));
select is(tests.move('Results', 5), 'Abs Int Lit Met Res Dis Con Ref | 12345678', 'moving to the same place changes nothing');
select is(tests.move('Results', null), 'Abs Int Lit Met Res Dis Con Ref | 12345678', 'nor does moving nowhere');
select is((select count(*)::text from public.activity_log where project_id = tests.id('g')), tests.val('log'), 'and is not logged');
select is((select payload - 'title' from public.activity_log where project_id = tests.id('g') and event_type = 'section.moved' order by id limit 1),
  '{"from": 5, "to": 2}'::jsonb, 'a move is logged with both positions');

-- ---- editing
select tests.sign_in('prof');
select throws_ok($$ select tests.save(0, 'x') $$, '42501', 'only a student on this project can edit the paper');

select tests.sign_in('student');
select is(tests.save(0, 'One two  three', 2), '{"status": "saved", "version": 2}'::jsonb, 'each step is one version');
select results_eq($$ select version, word_count, status::text, last_edited_by, content from tests.section() $$,
  $$ values (2, 3, 'drafting', tests.id('student'), tests.doc('One two  three')) $$, 'the section keeps the text, and is now being drafted');
select results_eq($$ select version, author_id, client_id from public.section_steps where section_id = tests.id('p_section') order by version $$,
  $$ values (1, tests.id('student'), 'client-1'), (2, tests.id('student'), 'client-1') $$, 'and every step');

select is(tests.save(base, 'lost?'), '{"status": "conflict", "version": 2}'::jsonb, 'an edit made on version ' || coalesce(base::text, 'null') || ' is a conflict')
from unnest(array[0, 1, 3, null]) base;
select results_eq($$ select version, content from tests.section() $$, $$ values (2, tests.doc('One two  three')) $$, 'a conflict overwrites nothing');
select is((select count(*) from public.section_steps where section_id = tests.id('p_section')), 2::bigint, 'and stores no steps');
select is(tests.save(2, 'One two three four'), '{"status": "saved", "version": 3}'::jsonb, 'the retry on top of the latest version is saved');
select is(
  (select steps_hash from tests.section()),
  (select encode(extensions.digest(concat_ws('|', h2, section_id, 3, author_id, step), 'sha256'), 'hex')
   from public.section_steps,
     (select encode(extensions.digest(concat_ws('|', encode(extensions.digest(concat_ws('|', repeat('0', 64), a.section_id, 1, a.author_id, a.step), 'sha256'), 'hex'), b.section_id, 2, b.author_id, b.step), 'sha256'), 'hex') as h2
      from public.section_steps a, public.section_steps b
      where a.section_id = tests.id('p_section') and a.version = 1 and b.section_id = a.section_id and b.version = 2) prev
   where section_id = tests.id('p_section') and version = 3),
  'steps_hash can be recomputed from the steps');

select throws_ok(format('select public.save_section_steps(tests.id(''p_section''), 3, ''c'', %L, %L)', steps, content), '23514', 'that edit is not valid or is too large', 'refused: ' || label)
from (values
  ('no steps', '[]'::jsonb, tests.doc('x')),
  ('steps that are not a list', '{}', tests.doc('x')),
  ('null steps', null, tests.doc('x')),
  ('a step without a type', '[{}]', tests.doc('x')),
  ('a step that is not an object', '[1]', tests.doc('x')),
  ('too many steps', tests.steps(501), tests.doc('x')),
  ('no document', tests.steps(), null),
  ('something other than a document', tests.steps(), '{"type": "paragraph"}'),
  ('a document over 2 MB', tests.steps(), tests.doc(repeat('x', 2000000)))
) as bad (label, steps, content);
select throws_ok($$ select public.save_section_steps(tests.id('p_section'), 3, '', tests.steps(), tests.doc('x')) $$, '23514', null, 'refused: no client id');
select is((select version from tests.section()), 3, 'a refused edit leaves nothing behind');

-- ---- status
select throws_ok($$ select tests.set_status('approved', 3) $$, '42501', 'only a professor can approve a section');
select throws_ok($$ select tests.set_status('not_started', 3) $$, '23514', 'that status can''t be set by hand');
select throws_ok($$ select tests.set_status(null, 3) $$, '23514', 'that status can''t be set by hand');
select throws_ok($$ select tests.set_status('ready_for_review', 2) $$, '23514', 'this section has changed since you opened it');
select lives_ok($$ select tests.set_status('ready_for_review', 3) $$, 'a student can ask for a review');
select tests.save(3, 'Still being polished');
select is((select status::text from tests.section()), 'ready_for_review', 'and keep editing meanwhile');

select tests.sign_in('prof');
select throws_ok($$ select tests.set_status('approved', 3) $$, '23514', 'this section has changed since you opened it', 'nobody approves text they have not seen');
select throws_ok($$ select tests.set_status('approved', null) $$, '23514', 'this section has changed since you opened it');
select throws_ok($$ select public.set_section_status((select id from public.sections where project_id = tests.id('p') and position = 1), 'approved', 0) $$,
  '23514', 'this section has no text yet');
select lives_ok($$ select tests.set_status('approved', 4) $$, 'a professor can approve what is on screen');

select tests.sign_in('student');
select throws_ok($$ select tests.set_status('drafting', 4) $$, '42501', 'only a professor can reopen an approved section');
select throws_ok($$ select tests.set_status('ready_for_review', 4) $$, '42501', 'only a professor can reopen an approved section');
select tests.save(4, 'Changed after approval');
select is((select status::text from tests.section()), 'drafting', 'editing an approved section reopens it');
select results_eq(
  $$ select payload ->> 'from', payload ->> 'to', payload ->> 'reason' from public.activity_log
     where entity_id = tests.val('p_section') and event_type = 'section.status_changed' order by id $$,
  $$ values ('not_started', 'drafting', 'edited'), ('drafting', 'ready_for_review', null), ('ready_for_review', 'approved', null), ('approved', 'drafting', 'edited') $$,
  'every change of status is logged');

select tests.sign_in('prof');
select tests.set_status('approved', 5);
select lives_ok($$ select tests.set_status('drafting', 5) $$, 'a professor can take an approval back');

select tests.as_owner();
select * from finish();
rollback;
