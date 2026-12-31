-- Feature 1: projects, settings and invites.
begin;
\ir setup.psql
select no_plan();

-- ---- creating a project
select tests.sign_in('guest');
select lives_ok($$ select tests.keep('g', public.create_project('  Guest project ', null, null, null)::text) $$, 'a guest can create a project');
select results_eq($$ select title, citation_style::text from public.projects where id = tests.id('g') $$, $$ values ('Guest project', 'apa') $$);
select results_eq($$ select role::text from public.project_members where project_id = tests.id('g') $$, array['professor'], 'and becomes its professor');
select throws_ok($$ select public.create_project(' ', '', null, 'apa') $$, '23514', null, 'a project needs a title');
select results_eq(
  $$ select title from public.sections where project_id = tests.id('g') order by position $$,
  array['Abstract', 'Introduction', 'Literature Review', 'Methodology', 'Results', 'Discussion', 'Conclusion', 'References'],
  'a new project has the standard sections in order');
select results_eq(
  $$ select position, status::text, version, word_count from public.sections where project_id = tests.id('g') order by position $$,
  $$ select i, 'not_started', 0, 0 from generate_series(1, 8) i $$, 'none of them started');
select results_eq($$ select event_type from public.activity_log where project_id = tests.id('g') order by id $$,
  array['project.created', 'section.defaults_added'], 'both are logged');
select tests.as_owner();
select is_empty(
  $$ select p.id from public.projects p where (select count(*) from public.sections s where s.project_id = p.id) < 8 $$,
  'projects made before this feature have the standard sections too');

-- ---- settings
select tests.sign_in('student');
update public.projects set title = 'Hijacked' where id = tests.id('p');
select tests.sign_in('outsider');
update public.projects set title = 'Hijacked' where id = tests.id('p');
select tests.sign_in('prof');
select is((select title from public.projects where id = tests.id('p')), 'Project p', 'only the professor can change settings');
update public.projects set title = 'Renamed' where id = tests.id('p');
select results_eq(
  $$ select payload from public.activity_log where project_id = tests.id('p') and event_type = 'project.updated' $$,
  $$ values ('{"title": {"from": "Project p", "to": "Renamed"}}'::jsonb) $$, 'and the change is logged');
select throws_ok($$ update public.projects set created_by = tests.id('student') where id = tests.id('p') $$, '42501', null, 'nobody can change who created it');
update public.users set display_name = 'Hijacked' where id = tests.id('student');
select isnt((select display_name from public.users where id = tests.id('student')), 'Hijacked', 'nobody can rename someone else');

-- ---- invites
select tests.sign_in('student');
select throws_ok($$ select public.create_invite(tests.id('p'), 'x@db.researchmate.test') $$, '42501', 'only a professor on this project can invite');
select tests.sign_in('prof');
select throws_ok($$ select public.create_invite(tests.id('p'), 'not an address') $$, '23514', 'invalid email address');
select throws_ok($$ select public.create_invite(tests.id('p'), upper(tests.val('student_email'))) $$, '23505', 'that person is already a member of this project');
select tests.keep('t1', (select token from public.create_invite(tests.id('p'), tests.val('other_student_email'))));
select tests.keep('t2', (select token from public.create_invite(tests.id('p'), tests.val('other_student_email'))));
select tests.keep('t3', (select token from public.create_invite(tests.id('p'), tests.val('other_student_email'))));
select is_empty($$ select 1 from public.invites where token_hash in (tests.val('t1'), tests.val('t2')) $$, 'the token itself is never stored');

select tests.sign_in('outsider');
select throws_ok($$ select public.accept_invite(tests.val('t1')) $$, '42501', 'this invite was sent to a different email address');
select tests.sign_in('guest');
select throws_ok($$ select public.accept_invite(tests.val('t1')) $$, '42501', 'this invite was sent to a different email address', 'a guest has no address to match');
select throws_ok($$ select public.accept_invite('nonsense') $$, 'P0002', 'invite not found');

select tests.as_owner();
update public.invites set expires_at = now() where token_hash = encode(extensions.digest(tests.val('t3'), 'sha256'), 'hex');
select tests.sign_in('other_student');
select throws_ok($$ select public.accept_invite(tests.val('t3')) $$, '23514', 'invite has expired');
select lives_ok($$ select public.accept_invite(tests.val('t1')) $$, 'the invited person can accept');
select throws_ok($$ select public.accept_invite(tests.val('t1')) $$, '23514', 'invite has already been used');
select throws_ok($$ select public.accept_invite(tests.val('t2')) $$, '23505', 'you are already a member of this project');
select is((select role::text from public.project_members where project_id = tests.id('p') and user_id = tests.id('other_student')), 'student', 'an invite only ever adds a student');

select tests.as_owner();
select * from finish();
rollback;
