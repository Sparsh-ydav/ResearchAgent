-- The activity log and the stored edits can only grow, and the log's hash chain holds.
begin;
\ir setup.psql
select no_plan();

create function tests.save(p_who text, p_base integer) returns jsonb language plpgsql as $$
begin
  perform tests.sign_in(p_who);
  return public.save_section_steps(tests.id('p_section'), p_base, p_who, tests.steps(), tests.doc('text ' || p_base));
end $$;
create function tests.edits_logged() returns bigint language sql as
  $$ select count(*) from public.activity_log where entity_id = tests.val('p_section') and event_type = 'section.edited' $$;

-- ---- one "edited" entry per person and section every 15 minutes
select tests.sign_in('prof');
select tests.keep('token', (select token from public.create_invite(tests.id('p'), tests.val('other_student_email'))));
select tests.sign_in('other_student');
select public.accept_invite(tests.val('token'));

select tests.save('student', v) from generate_series(0, 3) v;
select is(tests.edits_logged(), 1::bigint, 'several saves in a row make one entry');
select is((select count(*) from public.section_steps where section_id = tests.id('p_section')), 4::bigint, 'while every step is stored');
select results_eq(
  $$ select payload ->> 'version', payload ->> 'content_hash', length(payload ->> 'steps_hash') from public.activity_log where entity_id = tests.val('p_section') and event_type = 'section.edited' $$,
  $$ select '1', encode(extensions.digest(tests.doc('text 0')::text, 'sha256'), 'hex'), 64 $$, 'the entry fingerprints the text and the steps');
select tests.save('other_student', 4);
select is(tests.edits_logged(), 2::bigint, 'another person gets their own entry');
select tests.sign_in('student');
select public.save_section_steps((select id from public.sections where project_id = tests.id('p') and position = 5), 0, 'c', tests.steps(), tests.doc('x'));
select is((select count(*) from public.activity_log where project_id = tests.id('p') and event_type = 'section.edited'), 3::bigint, 'and so does another section');

select tests.as_owner();
select set_config('request.jwt.claims', json_build_object('sub', tests.val('prof'))::text, true);
select is_empty($$ select * from public.verify_activity_chain(tests.id('p')) $$, 'the chain is valid after all of this');
select cmp_ok((select count(*) from public.activity_log where project_id = tests.id('p')), '>=', 8::bigint, 'and is not empty');

-- Time can't be wound back through the API, so age the entries with triggers off, on a savepoint.
savepoint aged;
set local session_replication_role = replica;
update public.activity_log set created_at = now() - interval '14 minutes 59 seconds' where entity_id = tests.val('p_section');
set local session_replication_role = origin;
select tests.save('student', 5);
select is(tests.edits_logged(), 2::bigint, 'just under 15 minutes later there is still one entry');
select tests.as_owner();
set local session_replication_role = replica;
update public.activity_log set created_at = now() - interval '15 minutes' where entity_id = tests.val('p_section');
set local session_replication_role = origin;
select tests.save('student', 6);
select tests.save('student', 7);
select is(tests.edits_logged(), 3::bigint, 'after 15 minutes the next save makes a new one');
select tests.as_owner();
select set_config('request.jwt.claims', json_build_object('sub', tests.val('prof'))::text, true);
select isnt_empty($$ select * from public.verify_activity_chain(tests.id('p')) $$, 'and verify_activity_chain() notices the changed dates');
rollback to savepoint aged;

-- One row in every append-only table.
select tests.keep('thread', gen_random_uuid()::text);
select tests.keep('request', gen_random_uuid()::text);
select tests.write(tests.paper(tests.para(tests.words('a'), tests.words('b', tests.mark('suggestion', tests.id('request'))))));
select public.request_ai_suggestion(tests.id('request'), tests.id('p_section'), 'grammar', 'b');
select public.open_comment_thread(tests.id('thread'), tests.id('p_section'), (tests.section()).version, 'c', tests.mark_step('comment', tests.id('thread')),
  tests.paper(tests.para(tests.words('a', tests.mark('comment', tests.id('thread'))), tests.words('b', tests.mark('suggestion', tests.id('request'))))), 'Why?');
select tests.sign_in('server');
select public.record_ai_suggestion(tests.id('request'), 'c', 'm', 'v');
select tests.sign_in('prof');
select public.decide_ai_suggestion(tests.id('request'), 'rejected', 'no');
select tests.as_owner();

-- ---- tampering is refused, even for the tables' owner
create function tests.append_only(p_who text) returns setof text language plpgsql as $$
declare v_table text;
begin
  if p_who = 'owner' then perform tests.as_owner(); else perform set_config('role', p_who, true); end if;
  foreach v_table in array array['activity_log', 'section_steps', 'comments', 'ai_requests', 'ai_suggestions', 'ai_suggestion_decisions', 'section_versions', 'comment_threads'] loop
    return next throws_ok(format('update public.%I set project_id = tests.id(''q'') where project_id = tests.id(''p'')', v_table), '42501', null, p_who || ' can''t update ' || v_table);
    return next throws_ok(format('delete from public.%I where project_id = tests.id(''p'')', v_table), '42501', null, p_who || ' can''t delete from ' || v_table);
    return next throws_ok(format('truncate public.%I cascade', v_table), '42501', null, p_who || ' can''t truncate ' || v_table);
  end loop;
  perform tests.as_owner();
end $$;
select tests.append_only(who) from unnest(array['owner', 'service_role']) who;
select throws_ok($$ truncate public.projects cascade $$, '42501', null, 'nor by truncating a table they refer to');
select throws_ok($$ delete from public.projects where id = tests.id('p') $$, null, null, 'nor by deleting the project');

-- A thread can be resolved, and nothing else about it can change.
select lives_ok($$ update public.comment_threads set resolved_at = now(), resolved_by = tests.id('prof') where id = tests.id('thread') $$, 'a thread can be resolved');
select throws_ok(format('update public.comment_threads set %s where id = tests.id(''thread'')', change), '42501', null, 'but not: ' || change)
from unnest(array[$$ quoted_text = 'other' $$, $$ created_by = tests.id('prof') $$, $$ created_at = now() - interval '1 day' $$, $$ id = gen_random_uuid() $$,
                  $$ section_id = tests.id('q_section') $$, $$ resolved_at = null, resolved_by = null, quoted_text = 'other' $$]) change;

-- ---- and if someone gets round that, the chain shows it
create function tests.problems_after(p_change text) returns bigint language plpgsql as $$
declare v_count bigint;
begin
  begin
    set local session_replication_role = replica;
    execute p_change;
    set local session_replication_role = origin;
    perform set_config('request.jwt.claims', json_build_object('sub', tests.val('prof'))::text, true);
    select count(*) into v_count from public.verify_activity_chain(tests.id('p'));
    raise exception 'undo' using errcode = 'P0099';
  exception when sqlstate 'P0099' then return v_count;
  end;
end $$;
select tests.keep('entry', (select id::text from public.activity_log where project_id = tests.id('p') order by id offset 2 limit 1));
select is(tests.problems_after('select 1'), 0::bigint, 'an untouched log has no problems');
select cmp_ok(tests.problems_after(change), '>', 0::bigint, 'detected: ' || change)
from unnest(array[
  $$ update public.activity_log set payload = '{}' where id = tests.val('entry')::bigint $$,
  $$ update public.activity_log set actor_id = null where id = tests.val('entry')::bigint $$,
  $$ delete from public.activity_log where id = tests.val('entry')::bigint $$
]) change;

select tests.sign_in('student');
select is_empty($$ select * from public.verify_activity_chain(tests.id('p')) $$, 'any member can check the chain');

select tests.as_owner();
select * from finish();
rollback;
