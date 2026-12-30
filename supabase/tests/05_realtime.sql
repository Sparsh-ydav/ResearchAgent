-- Who can listen on, and speak on, a project's private channel. Realtime decides this by reading
-- and writing realtime.messages as the visitor, with realtime.topic set to the channel's name.
begin;
\ir setup.psql
select no_plan();

create function tests.on_topic(p_who text, p_topic text) returns void language plpgsql as $$
begin
  perform set_config('realtime.topic', p_topic, true);
  perform tests.sign_in(p_who);
end $$;
create function tests.can_read(p_who text, p_topic text, p_extension text) returns boolean language plpgsql as $$
begin
  perform tests.on_topic(p_who, p_topic);
  return exists (select 1 from realtime.messages where topic = 'project:' || tests.val('p') and extension = p_extension);
end $$;
create function tests.say(p_extension text) returns void language sql as
  $$ insert into realtime.messages (topic, extension, event, private) values (realtime.topic(), p_extension, 'steps', true) $$;

select tests.keep('topic', 'project:' || tests.val('p'));
insert into realtime.messages (topic, extension, private) values (tests.val('topic'), 'broadcast', true), (tests.val('topic'), 'presence', true), (tests.val('topic'), 'postgres_changes', true);

select ok(tests.can_read(who, tests.val('topic'), ext), who || ' can receive ' || ext) from unnest(array['prof', 'student']) who, unnest(array['broadcast', 'presence']) ext;
select ok(not tests.can_read(who, tests.val('topic'), ext), who || ' can''t receive ' || ext)
from unnest(array['outsider', 'other_student', 'guest', 'anon']) who, unnest(array['broadcast', 'presence']) ext;
select ok(not tests.can_read('student', tests.val('topic'), 'postgres_changes'), 'nothing else is readable');
select ok(not tests.can_read('student', topic, 'broadcast'), 'a member can''t listen on ' || to_json(topic))
from unnest(array['project:' || tests.val('q'), 'project:', 'project:not-a-uuid', tests.val('p'), 'projects:' || tests.val('p'), tests.val('topic') || ':x', tests.val('topic') || E'\n', upper(tests.val('topic')), '']) topic;

select tests.on_topic('student', tests.val('topic'));
select lives_ok($$ select tests.say('presence') $$, 'a member can say what they are viewing');
select throws_ok($$ select tests.say('broadcast') $$, '42501', null, 'but can''t forge an edit');
select tests.on_topic('prof', tests.val('topic'));
select throws_ok($$ select tests.say('broadcast') $$, '42501', null, 'nor can the professor');
select tests.on_topic('student', 'project:' || tests.val('q'));
select throws_ok($$ select tests.say('presence') $$, '42501', null, 'a member can''t appear in another project');

select tests.as_owner();
create function tests.silent(p_who text) returns setof text language plpgsql as $$
begin
  perform tests.on_topic(p_who, tests.val('topic'));
  return next throws_ok($q$ select tests.say('presence') $q$, '42501', null, p_who || ' can''t appear in the project');
  return next throws_ok($q$ select tests.say('broadcast') $q$, '42501', null, p_who || ' can''t broadcast to the project');
end $$;
select tests.silent(who) from unnest(array['outsider', 'other_student', 'guest', 'anon']) who;

select tests.on_topic('student', tests.val('topic'));
select is_empty($$ update realtime.messages set payload = '{}' returning 1 $$, 'messages can''t be changed');

-- ---- what the functions announce
select tests.as_owner();
delete from realtime.messages where topic = tests.val('topic');
select tests.sign_in('student');
select public.save_section_steps(tests.id('p_section'), 0, 'c1', tests.steps(2), tests.doc('one two'));
select public.save_section_steps(tests.id('p_section'), 0, 'c1', tests.steps(), tests.doc('conflict'));
select public.save_section_steps(tests.id('p_section'), 2, 'c1', jsonb_build_array(jsonb_build_object('stepType', 'replace', 'text', repeat('x', 100001))), tests.doc('big'));
select tests.keep('source', public.add_source(tests.id('p'), 'url', 'T', '', null, 'https://example.org', null)::text);
select tests.sign_in('prof');
select public.review_source(tests.id('source'), 'approved', '');
select public.move_section(tests.id('p_section'), 1);
select public.set_section_status(tests.id('p_section'), 'approved', 3);
select tests.as_owner();
select results_eq(
  $$ select event || case when event = 'steps' then format(' %s-%s %s %s', payload ->> 'base_version', payload ->> 'version', payload ->> 'word_count',
       case when jsonb_typeof(payload -> 'steps') = 'array' then 'with steps' else 'without steps' end) else '' end
     from realtime.messages where topic = tests.val('topic') and private and event <> 'versions' order by inserted_at $$,
  array['steps 0-2 2 with steps', 'steps 2-3 1 without steps', 'sources', 'sources', 'sections', 'sections'],
  'each change is announced once on the private channel; conflicts aren''t, and very large edits go without their steps');
select is_empty(
  $$ select payload from realtime.messages where topic = tests.val('topic') and event = 'sources' and payload - 'id' <> jsonb_build_object('source_id', tests.val('source')) $$,
  'a source announcement names the source and nothing more');

select * from finish();
rollback;
