-- Practice projects: one person, a made-up professor, and nobody else.
begin;
\ir setup.psql
select no_plan();

select tests.sign_in('anon');
select throws_ok($$ select public.start_practice() $$, '42501', null, 'a visitor without an account has nowhere to put one');
select tests.sign_in('guest');
select tests.keep('practice', public.start_practice()::text);
select is(public.start_practice()::text, tests.val('practice'), 'someone has one practice project, however often they ask');
select is((select role::text from public.project_members where project_id = tests.id('practice') and user_id = tests.id('guest')), 'student', 'they are its student');
select is((select count(*)::integer from public.sections where project_id = tests.id('practice')), 8, 'it has the usual sections');
select is((select status::text from public.sources where project_id = tests.id('practice')), 'approved', 'and a source that is ready to cite');
select is((select display_name from public.users where id = '00000000-0000-4000-8000-000000000001'), 'Sample professor', 'its professor has a name');
select lives_ok($$ select public.add_section(tests.id('practice'), 'Appendix') $$, 'they can work in it');
select lives_ok($$ select public.verify_activity_chain(tests.id('practice')) $$, 'its record can be checked');
select is_empty($$ select * from public.verify_activity_chain(tests.id('practice')) $$, 'and is unbroken');
select throws_ok($$ update public.projects set practice = false where id = tests.id('practice') $$, '42501', null, 'nobody can turn it into a real project');
select throws_ok($$ select public.delete_project(tests.id('practice')) $$, '42501', null, 'being its only person does not make them its professor');
select throws_ok($$ select public.create_invite(tests.id('practice'), 'a@b.test') $$, '42501', null, 'so they cannot invite anyone');
select throws_ok($$ select public.sample_professor() $$, '42501', null, 'the made-up professor is an internal matter');

-- ---- other people
select tests.sign_in('student');
select is_empty($$ select 1 from public.projects where id = tests.id('practice') $$, 'another student cannot open it');
select is_empty($$ select 1 from public.users where id = '00000000-0000-4000-8000-000000000001' $$, 'and has nothing to do with its professor');
select throws_ok($$ select public.end_practice(tests.id('practice')) $$, '42501', 'practice project not found', 'or delete it');
select throws_ok($$ select public.end_practice(tests.id('p')) $$, '42501', 'practice project not found', 'a real project cannot be deleted this way by its student');
select isnt(public.start_practice()::text, tests.val('practice'), 'everyone gets their own');
select is_empty($$ select 1 from public.users where id = tests.id('guest') $$, 'sharing the made-up professor does not introduce people to each other');
select tests.sign_in('prof');
select throws_ok($$ select public.end_practice(tests.id('p')) $$, '42501', 'practice project not found', 'or by its professor');

-- ---- the made-up professor
select tests.as_owner();
select is((select email from auth.users where id = '00000000-0000-4000-8000-000000000001')::text, null, 'has no address to send a sign-in link to');
select is((select encrypted_password from auth.users where id = '00000000-0000-4000-8000-000000000001')::text, null, 'and no password');
select is_empty($$ select 1 from public.project_members m join public.projects p on p.id = m.project_id where m.user_id = '00000000-0000-4000-8000-000000000001' and not p.practice $$, 'and is on no real project');

-- ---- the end
select tests.sign_in('guest');
select is(public.end_practice(tests.id('practice')), '{}'::text[], 'its student can delete it');
select tests.as_owner();
select is_empty($$ select 1 from public.projects where id = tests.id('practice') $$, 'for good');
select is_empty($$ select 1 from public.activity_log where project_id = tests.id('practice') $$, 'with its record');
select tests.sign_in('guest');
select isnt(public.start_practice()::text, tests.val('practice'), 'and can start again');
select tests.keep('practice', public.start_practice()::text);
select lives_ok($$ select public.close_my_account() $$, 'it does not stand in the way of closing an account');
select tests.as_owner();
select is_empty($$ select 1 from public.projects where id = tests.id('practice') $$, 'and goes with it');

select * from finish();
rollback;
