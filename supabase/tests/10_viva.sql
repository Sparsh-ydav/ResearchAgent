-- Feature 6: the viva package holds the whole record, for the professor only.
begin;
\ir setup.psql
select no_plan();

-- A little of everything.
select tests.keep(k, gen_random_uuid()::text) from unnest(array['t', 's1', 's2', 's3']) k;
select tests.write(tests.paper(tests.para(tests.words('One', tests.mark('suggestion', tests.id('s1'))), tests.words(' two '), tests.words('three', tests.mark('suggestion', tests.id('s2'))))));
select public.request_ai_suggestion(tests.id('s1'), tests.id('p_section'), 'clarity', 'One');
select public.request_ai_suggestion(tests.id('s2'), tests.id('p_section'), 'grammar', 'three');
select tests.sign_in('server');
select public.record_ai_suggestion(tests.id('s1'), 'First', 'model-1', 'clarity-v1');
select tests.sign_in('prof');
select public.decide_ai_suggestion(tests.id('s1'), 'rejected', 'No');
select public.open_comment_thread(tests.id('t'), tests.id('p_section'), 1, 'c', tests.mark_step('comment', tests.id('t'), 'addMark', 4, 9),
  tests.paper(tests.para(tests.words('One', tests.mark('suggestion', tests.id('s1'))), tests.words(' two ', tests.mark('comment', tests.id('t'))), tests.words('three', tests.mark('suggestion', tests.id('s2'))))), 'Why two?');
select tests.sign_in('student');
select public.reply_to_thread(tests.id('t'), 'Why not?');
select tests.keep('source', public.add_source(tests.id('p'), 'url', 'Site', 'Lee, K.', 2020, 'https://example.org', null)::text);

-- And something in another project, which must not show up.
select tests.sign_in('other_student');
select public.add_source(tests.id('q'), 'url', 'Other project', '', null, 'https://example.org', null);

select tests.sign_in('student');
select throws_ok($$ select public.generate_viva_package(tests.id('p')) $$, '42501', 'only a professor can generate the viva package');
select tests.sign_in('outsider');
select throws_ok($$ select public.generate_viva_package(tests.id('p')) $$, '42501', 'project not found', 'another project''s professor can''t');
select tests.as_owner();
select is_empty($$ select 1 from public.activity_log where event_type = 'viva.generated' and project_id = tests.id('p') $$, 'a refusal isn''t logged as a package');

select tests.sign_in('prof');
select tests.keep('viva', public.generate_viva_package(tests.id('p'))::text);
select tests.as_owner();
create function tests.viva(p_path text) returns jsonb language sql as $$ select tests.val('viva')::jsonb #> p_path::text[] $$;
create function tests.ids(p_key text) returns setof text language sql as $$ select e ->> 'id' from jsonb_array_elements(tests.viva(array[p_key]::text)) e $$;

select set_eq($$ select jsonb_object_keys(tests.val('viva')::jsonb) $$,
  array['generated_at', 'generated_by', 'project', 'people', 'timeline', 'chain', 'sources', 'sections', 'versions', 'ai', 'comments'], 'the package has every part');
select is(tests.viva('{project,id}') #>> '{}', tests.val('p'), 'of the right project');
select results_eq($$ select tests.ids('timeline') $$, $$ select id::text from public.activity_log where project_id = tests.id('p') order by id $$, 'the timeline is the whole log, in order');
select is(tests.viva('{timeline,-1,event_type}') #>> '{}', 'viva.generated', 'ending with the package itself');
select is(tests.viva('{chain,problems}'), '[]'::jsonb, 'the chain is valid');
select is(tests.viva('{chain,latest_hash}'), tests.viva('{timeline,-1,hash}'), 'and the latest hash is that of the last entry');
select is(tests.viva('{chain,entries}')::integer, jsonb_array_length(tests.viva('{timeline}')), 'with every entry counted');
select results_eq($$ select tests.ids('sections') $$, $$ select id::text from public.sections where project_id = tests.id('p') order by position $$, 'all sections in order');
select is(tests.viva('{sections,1,content}'), (tests.section()).content, 'with their text');
select results_eq($$ select tests.ids('versions') $$, $$ select id::text from public.section_versions where project_id = tests.id('p') order by section_id, number $$, 'all versions');
select results_eq($$ select tests.ids('sources') $$, array[tests.val('source')], 'this project''s sources only');
select set_eq($$ select tests.ids('people') $$, array[tests.val('prof'), tests.val('student')], 'its people');
-- Requests made in the same instant may come in either order.
select results_eq(
  $$ select e ->> 'id', e ->> 'original', e ->> 'suggested', e ->> 'model', e ->> 'decision', e ->> 'note', e ->> 'requested_by', e ->> 'decided_by' from jsonb_array_elements(tests.viva('{ai}')) e order by 2 $$,
  $$ values (tests.val('s1'), 'One', 'First', 'model-1', 'rejected', 'No', tests.val('student'), tests.val('prof')), (tests.val('s2'), 'three', null, null, null, null, tests.val('student'), null) $$,
  'every AI request, including one that was never answered');
select results_eq(
  $$ select t ->> 'quoted_text', c ->> 'body', c ->> 'author_id' from jsonb_array_elements(tests.viva('{comments}')) t, jsonb_array_elements(t -> 'comments') c order by 2 desc $$,
  $$ values (' two ', 'Why two?', tests.val('prof')), (' two ', 'Why not?', tests.val('student')) $$, 'and every comment in its thread');

-- An empty project still makes a package.
select tests.sign_in('guest');
select tests.keep('g', public.create_project('G', '', null, 'apa')::text);
select results_eq($$ select v -> 'sources', v -> 'ai', v -> 'comments', v -> 'versions', jsonb_array_length(v -> 'sections') from public.generate_viva_package(tests.id('g')) v $$,
  $$ values ('[]'::jsonb, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, 8) $$, 'a new project has empty lists, not nulls');

select tests.as_owner();
select * from finish();
rollback;
