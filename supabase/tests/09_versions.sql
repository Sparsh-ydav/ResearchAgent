-- Feature 5: when versions are saved, what they hold, and restoring them.
begin;
\ir setup.psql
select no_plan();

create function tests.history() returns text language sql as
  $$ select string_agg(format('%s %s', number, reason), ', ' order by number) from public.section_versions where section_id = tests.id('p_section') $$;
create function tests.version(p_number integer) returns public.section_versions language sql as
  $$ select * from public.section_versions where section_id = tests.id('p_section') and number = p_number $$;
-- p_size is the size of the text being replaced: its characters, and two for each paragraph.
create function tests.restore(p_number integer, p_size integer, p_content jsonb default null, p_base integer default null, p_steps jsonb default null) returns jsonb language sql as $$
  select public.restore_section_version((v).id, coalesce(p_base, (tests.section()).version), 'c',
    coalesce(p_steps, tests.replace_step(0, p_size, variadic array(select jsonb_array_elements((v).content -> 'content')))), coalesce(p_content, (v).content))
  from (select tests.version(p_number)) x (v)
$$;
-- Edits can't be made older afterwards, so this stores one as if it had been made then.
create function tests.write_ago(p_ago interval, p_text text) returns void language plpgsql as $$
declare v_id bigint;
begin
  perform tests.as_owner();
  set local session_replication_role = replica; -- no triggers
  insert into public.section_steps (section_id, project_id, version, step, client_id, author_id, created_at)
  values (tests.id('p_section'), tests.id('p'), (tests.section()).version + 1, tests.steps() -> 0, 'c', tests.id('student'), now() - p_ago);
  update public.sections set version = version + 1, content = tests.doc(p_text), last_edited_at = now() - p_ago, last_edited_by = tests.id('student') where id = tests.id('p_section');
  set local session_replication_role = origin;
end $$;

-- ---- by hand, and on a change of status
select tests.sign_in('student');
select throws_ok($$ select public.save_section_version(tests.id('p_section'), 0) $$, '23514', 'nothing has changed since the last version', 'an empty section has nothing to save');
select tests.write(tests.doc('One'));
select is(tests.history(), '1 status', 'the first edit starts the draft, which is a version');
select tests.write(tests.paper(tests.para(tests.words('One')), tests.para(tests.words('Two'))));
select is(tests.history(), '1 status', 'an edit alone isn''t');
select throws_ok($$ select public.save_section_version(tests.id('p_section'), 1) $$, '23514', 'this section has changed since you opened it');
select lives_ok($$ select public.save_section_version(tests.id('p_section'), 2) $$, 'a student can save a version');
select throws_ok($$ select public.save_section_version(tests.id('p_section'), 2) $$, '23514', 'nothing has changed since the last version', 'but not the same one twice');
select results_eq(
  $$ select number, reason::text, title, status::text, content, step_version, steps_hash, word_count, diff, author_id, created_at > now() - interval '1 minute' from tests.version(2) $$,
  $$ select 2, 'manual', title, 'drafting', content, 2, steps_hash, 2, '[{"op": "added", "line": 2, "text": "Two"}]'::jsonb, tests.id('student'), true from tests.section() $$,
  'a version holds the text, its author, time, word count and what changed');
select tests.sign_in('prof');
select throws_ok($$ select public.save_section_version(tests.id('p_section'), 2) $$, '42501', 'only a student on this project can save a version');
select public.set_section_status(tests.id('p_section'), 'approved', 2);
select results_eq($$ select reason::text, status::text, diff, author_id from tests.version(3) $$, $$ values ('status', 'approved', '[]'::jsonb, tests.id('prof')) $$, 'approving saves a version by the professor');

-- A comment is no reason for a version.
select tests.keep('t', gen_random_uuid()::text);
select tests.write(tests.paper(tests.para(tests.words('One', tests.mark('comment', tests.id('t')))), tests.para(tests.words('Two'))), tests.mark_step('comment', tests.id('t')));
select throws_ok($$ select public.save_section_version(tests.id('p_section'), 3) $$, '23514', 'nothing has changed since the last version', 'a comment is not a change to the text');
select tests.write(tests.doc('Three'));
select is(tests.history(), '1 status, 2 manual, 3 status, 4 status', 'reopening an approved section saves a version');

-- ---- every 15 minutes of editing
select tests.write_ago('14 minutes 59 seconds', 'Four');
select tests.write(tests.doc('Five'));
select is(tests.history(), '1 status, 2 manual, 3 status, 4 status', 'no autosave until 15 minutes after the first unsaved edit');
select tests.sign_in('student');
select public.save_section_version(tests.id('p_section'), (tests.section()).version);
select tests.write_ago('15 minutes', 'Almost six');
select tests.write(tests.doc('Six'));
select is((tests.version(6)).reason::text, 'autosave', 'the next edit after 15 minutes saves a version');
savepoint six;
select tests.write(tests.doc('Seven'));
select is(tests.version(7), null, 'and starts the 15 minutes again');
rollback to six;
select tests.write_ago('20 minutes', 'Seven');
select tests.sign_in('prof');
select public.open_comment_thread(tests.id('t'), tests.id('p_section'), (tests.section()).version, 'c', tests.mark_step('comment', tests.id('t'), 'addMark', 1, 6),
  tests.paper(tests.para(tests.words('Seven', tests.mark('comment', tests.id('t'))))), 'x');
select is(tests.version(7), null, 'a comment doesn''t set off an autosave');
select tests.write(tests.doc('Six'));
select is(tests.version(7), null, 'nor does text that is back to what the last version holds');

-- ---- restoring
select tests.write(tests.doc('Unsaved work'));
select is((tests.version(7)).reason::text, 'autosave', '(the 20 minutes above are up)');
select tests.write(tests.doc('More unsaved work'));
select tests.sign_in('prof');
select throws_ok($$ select tests.restore(2, 19) $$, '42501', 'only a student on this project can restore a version');
select tests.sign_in('student');
select throws_ok($$ select public.restore_section_version(gen_random_uuid(), 1, 'c', tests.steps(), '{}') $$, '42501', 'version not found');
select throws_ok(format('select tests.restore(2, 19, %L)', content), '23514', 'that edit is not the version you chose', 'restoring must match the version ' || n)
from unnest(array[tests.doc('One'), tests.doc('Made up'), (tests.version(2)).content || '{"extra": 1}']) with ordinality x (content, n);
select throws_ok($$ select public.restore_section_version((tests.version(2)).id, (tests.section()).version, 'c', tests.steps(), null) $$, '23514', 'that edit is not the version you chose', 'or be there at all');
select throws_ok(format('select tests.restore(2, %s, null, null, %L)', size, steps), '23514', 'that edit is not the version you chose', 'nor can the steps differ: ' || label) from (values
  ('part of the text left', 18, null::jsonb), ('past the end', 20, null), ('nothing replaced', 19, tests.steps()), ('no steps', 19, '[]'),
  ('another edit after it', 19, tests.replace_step(0, 19, variadic array(select jsonb_array_elements((tests.version(2)).content -> 'content'))) || tests.steps())
) bad (label, size, steps);
select is(tests.restore(2, 19, null, 1) ->> 'status', 'conflict', 'restoring over a newer edit is a conflict');
select is(tests.restore(2, 19) ->> 'status', 'saved', 'a student can restore');
select is((tests.section()).content, (tests.version(2)).content, 'which brings the text back');
select results_eq($$ select number, reason::text, restored_from, content from public.section_versions where section_id = tests.id('p_section') and number > 7 order by number $$,
  $$ values (8, 'autosave', null, tests.doc('More unsaved work')), (9, 'restore', (tests.version(2)).id, (tests.version(2)).content) $$,
  'as a new version, after saving what it replaces');
select is((tests.version(9)).diff, '[{"op": "removed", "line": 1, "text": "More unsaved work"}, {"op": "added", "line": 1, "text": "One"}, {"op": "added", "line": 2, "text": "Two"}]'::jsonb, 'and its diff shows what it did');
select throws_ok($$ select tests.restore(2, 10) $$, '23514', 'the section already reads like that version');
select tests.sign_in('prof');
select public.set_section_status(tests.id('p_section'), 'approved', (tests.section()).version);
select tests.sign_in('student');
select tests.restore(1, 10);
select results_eq($$ select number, reason::text, status::text from public.section_versions where section_id = tests.id('p_section') and number > 9 order by number $$,
  $$ values (10, 'status', 'approved'), (11, 'restore', 'drafting') $$, 'restoring over an approved section reopens it, in one version');

-- ---- an approved suggestion
select tests.keep('s', gen_random_uuid()::text);
select tests.write(tests.paper(tests.para(tests.words('A very', tests.mark('suggestion', tests.id('s'))), tests.words(' dry year'))));
select public.request_ai_suggestion(tests.id('s'), tests.id('p_section'), 'tighten', 'A very');
select tests.sign_in('server');
select public.record_ai_suggestion(tests.id('s'), 'A', 'm', 'v');
select tests.sign_in('prof');
select public.set_section_status(tests.id('p_section'), 'approved', (tests.section()).version);
select tests.write(tests.paper(tests.para(tests.words('A very', tests.mark('suggestion', tests.id('s'))), tests.words(' dry year'))), tests.mark_step('suggestion', tests.id('s')));
savepoint undecided;
select tests.sign_in('prof');
select public.decide_ai_suggestion(tests.id('s'), 'rejected', '');
select is(tests.version(13), null, 'a rejected suggestion saves no version');
rollback to undecided;
select tests.sign_in('prof');
select public.decide_ai_suggestion(tests.id('s'), 'approved', '', (tests.section()).version, 'c', tests.replace_step(1, 7, tests.words('A', tests.mark('suggestion', tests.id('s')))),
  tests.paper(tests.para(tests.words('A', tests.mark('suggestion', tests.id('s'))), tests.words(' dry year'))));
select results_eq($$ select number, reason::text, author_id, diff from public.section_versions where section_id = tests.id('p_section') and number > 12 $$,
  $$ values (13, 'suggestion', tests.id('prof'), '[{"op": "removed", "line": 1, "text": "A very dry year"}, {"op": "added", "line": 1, "text": "A dry year"}]'::jsonb) $$,
  'an approved one saves exactly one, showing its change');
select tests.write(tests.doc('Later'));
select tests.sign_in('student');
select public.save_section_version(tests.id('p_section'), (tests.section()).version);
select tests.sign_in('prof');
select public.set_section_status(tests.id('p_section'), 'approved', (tests.section()).version);
select is((tests.version(15)).reason::text, 'status', 'versions carry on as usual afterwards');
select is((select max(number)::bigint from public.section_versions where section_id = tests.id('p_section')), (select count(*) from public.activity_log where event_type = 'version.saved' and payload ->> 'section_id' = tests.val('p_section')),
  'every version is logged');

-- ---- diff_lines(): applying the diff to the old text must give the new one, with as few changes as possible
select tests.as_owner();
create function tests.apply_diff(p_old text, p_diff jsonb) returns text language plpgsql as $$
declare
  v_kept text[] := '{}';
  v_out text[] := '{}';
  v_lines text[] := case when p_old = '' then '{}' else string_to_array(p_old, E'\n') end;
  v_added jsonb := '{}';
  v_next integer := 1;
begin
  for i in 1 .. cardinality(v_lines) loop
    if not exists (select 1 from jsonb_array_elements(p_diff) d where d ->> 'op' = 'removed' and (d ->> 'line')::integer = i and d ->> 'text' = v_lines[i]) then
      v_kept := v_kept || v_lines[i];
    end if;
  end loop;
  select coalesce(jsonb_object_agg(d ->> 'line', d -> 'text'), '{}') into v_added from jsonb_array_elements(p_diff) d where d ->> 'op' = 'added';
  for i in 1 .. cardinality(v_kept) + (select count(*) from jsonb_object_keys(v_added)) loop
    if v_added ? i::text then v_out := v_out || (v_added ->> i::text);
    else v_out := v_out || v_kept[v_next]; v_next := v_next + 1; end if;
  end loop;
  return array_to_string(v_out, E'\n');
end $$;
select results_eq(format('select public.diff_lines(%L, %L)', old, new), array[want::jsonb], label) from (values
  ('nothing', '', '', '[]'),
  ('the same', E'a\nb', E'a\nb', '[]'),
  ('all new', '', E'a\nb', '[{"op": "added", "line": 1, "text": "a"}, {"op": "added", "line": 2, "text": "b"}]'),
  ('all gone', 'a', '', '[{"op": "removed", "line": 1, "text": "a"}]'),
  ('a line changed', E'a\nb\nc', E'a\nx\nc', '[{"op": "removed", "line": 2, "text": "b"}, {"op": "added", "line": 2, "text": "x"}]'),
  ('a line moved', E'a\nb\nc', E'c\na\nb', '[{"op": "added", "line": 1, "text": "c"}, {"op": "removed", "line": 3, "text": "c"}]')
) cases (label, old, new, want);
select setseed(0.42);
create table tests.pairs as
  select i, array_to_string(array(select chr(97 + (random() * 4)::integer) from generate_series(1, (i % 9) + (i * 0))), E'\n') as old,
            array_to_string(array(select chr(97 + (random() * 4)::integer) from generate_series(1, (i % 7) + (i * 0))), E'\n') as new
  from generate_series(1, 400) i;
select is_empty($$ select * from tests.pairs where tests.apply_diff(old, public.diff_lines(old, new)) <> new $$, 'random texts: the diff turns the old into the new');
select is_empty($$ select * from tests.pairs where jsonb_array_length(public.diff_lines(old, new)) <> jsonb_array_length(public.diff_lines(new, old)) $$, 'random texts: both directions are equally short');
select ok(tests.apply_diff(o, public.diff_lines(o, n)) = n, 'a rewrite too large to compare is still right')
from (select string_agg('old ' || i, E'\n') o, string_agg('new ' || i, E'\n') n from generate_series(1, 250) i) big;

select * from finish();
rollback;
