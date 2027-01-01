-- Profiles, deleting and restoring projects, leaving, closing an account, word goals.
begin;
\ir setup.psql
select no_plan();

-- ---- profiles
select tests.sign_in('student');
select lives_ok($$ select public.update_profile(' Alice Chen ', 'University of X', 'Soil', 'I dig.', 'https://example.org/me', '0000-0002-1825-0097') $$, 'someone can fill in their profile');
select throws_ok($$ select public.update_profile('A', '', '', '', 'javascript:alert(1)', '') $$, '23514', null, 'a website must be a web address');
select throws_ok($$ select public.update_profile('A', '', '', '', '', '1234') $$, '23514', null, 'an ORCID must look like one');
select throws_ok($$ select public.update_profile('', '', '', '', '', '') $$, '23514', 'a name must be 1 to 120 characters', 'a name is needed');
select throws_ok($$ update public.users set bio = 'x' $$, '42501', null, 'and only through the function');
select tests.sign_in('prof');
select is((select affiliation from public.users where id = tests.id('student')), 'University of X', 'a colleague can read it');
select is(public.profile_of(tests.id('student')) -> 'projects' -> 0 ->> 'role', 'student', 'and see the projects they share');
select tests.sign_in('outsider');
select is_empty($$ select 1 from public.users where id = tests.id('student') $$, 'a stranger cannot read a profile');
select is(public.profile_of(tests.id('student')), null, 'or the work behind it');
select tests.write(tests.doc('Some words'), tests.steps(3));
select is((public.profile_of(tests.id('student')) ->> 'edits')::integer, 3, 'someone sees their own edits counted');

-- ---- word goals
select lives_ok($$ select public.set_word_goal(tests.id('p_section'), 500) $$, 'a member can set a goal');
select throws_ok($$ select public.set_word_goal(tests.id('p_section'), 0) $$, '23514', 'a word goal must be 1 to 100,000 words', 'but not zero');
select lives_ok($$ select public.set_word_goal(tests.id('p_section'), null) $$, 'and take it away');
select tests.sign_in('outsider');
select throws_ok($$ select public.set_word_goal(tests.id('p_section'), 5) $$, '42501', 'section not found', 'a stranger cannot');

-- ---- deleting and restoring
select tests.sign_in('student');
select throws_ok($$ select public.delete_project(tests.id('p')) $$, '42501', 'only a professor on this project can delete it', 'a student cannot delete a project');
select tests.sign_in('outsider');
select throws_ok($$ select public.delete_project(tests.id('p')) $$, '42501', null, 'nor can a professor of another one');
select tests.sign_in('prof');
select tests.keep('token', token) from public.create_invite(tests.id('p'), tests.val('other_student_email'));
select lives_ok($$ select public.delete_project(tests.id('p')) $$, 'its professor can');
select is_empty($$ select 1 from public.projects where id = tests.id('p') $$, 'it is gone from their list');
select is_empty($$ select 1 from public.sections where project_id = tests.id('p') $$, 'with its sections');
select results_eq($$ select title, removable from public.deleted_projects() $$, $$ values ('Project p', false) $$, 'and listed as deleted');
select throws_ok($$ select public.remove_project(tests.id('p')) $$, '42501', null, 'it cannot be removed for good: a student has worked in it');
select tests.sign_in('student');
select throws_ok($$ select public.save_section_steps(tests.id('p_section'), 3, 'c', tests.steps(), tests.doc('x')) $$, '42501', null, 'nobody can write in a deleted project');
select is_empty($$ select 1 from public.unread_comments() union all select 1 from public.waiting_for_me() $$, 'or is told about it');
select throws_ok($$ select public.restore_project(tests.id('p')) $$, '42501', 'only a professor on this project can restore it', 'a student cannot restore it');
select tests.sign_in('other_student');
select throws_ok($$ select public.accept_invite(tests.val('token')) $$, '23514', 'invite has expired', 'an open invite has ended');
select tests.sign_in('prof');
select lives_ok($$ select public.restore_project(tests.id('p')) $$, 'its professor can restore it');
select is((select content from public.sections where id = tests.id('p_section')), tests.doc('Some words'), 'with every word');
select is_empty($$ select * from public.verify_activity_chain(tests.id('p')) $$, 'and an unbroken record');
select bag_has($$ select event_type from public.activity_log where project_id = tests.id('p') $$, $$ values ('project.deleted'), ('project.restored') $$, 'that says what happened');

-- ---- removing for good
select tests.keep('mine', public.create_project('Mine', '', null, 'apa')::text);
select throws_ok($$ select public.remove_project(tests.id('mine')) $$, '42501', null, 'a project has to be deleted first');
select public.delete_project(tests.id('mine'));
select tests.sign_in('outsider');
select throws_ok($$ select public.remove_project(tests.id('mine')) $$, '42501', null, 'by its own professor');
select tests.sign_in('prof');
select is((select removable from public.deleted_projects() where project_id = tests.id('mine')), true, 'a project only they worked in can be removed for good');
select is(public.remove_project(tests.id('mine')), '{}'::text[], 'and it is');
select tests.as_owner();
select is_empty($$ select 1 from public.projects where id = tests.id('mine') union all select 1 from public.activity_log where project_id = tests.id('mine') union all select 1 from public.sections where project_id = tests.id('mine') $$, 'nothing of it is left');
select throws_ok($$ delete from public.activity_log where project_id = tests.id('p') $$, '42501', null, 'other history still cannot be deleted, even by the owner of the database');
select throws_ok($$ update public.activity_log set payload = '{}' where project_id = tests.id('p') $$, '42501', null, 'or changed');

-- ---- leaving
select tests.sign_in('student');
select throws_ok($$ select public.remove_member(tests.id('p'), tests.id('prof')) $$, '42501', 'only a professor can remove someone', 'a student cannot remove anyone');
select tests.sign_in('prof');
select throws_ok($$ select public.remove_member(tests.id('p'), tests.id('prof')) $$, '23514', null, 'a professor cannot leave their own project');
select tests.sign_in('outsider');
select throws_ok($$ select public.remove_member(tests.id('p'), tests.id('student')) $$, '42501', 'project not found', 'a stranger cannot remove anyone');
select tests.sign_in('student');
select lives_ok($$ select public.remove_member(tests.id('p'), tests.id('student')) $$, 'a student can leave');
select is_empty($$ select 1 from public.sections where project_id = tests.id('p') $$, 'and then cannot open the project');
select tests.sign_in('prof');
select is((select display_name from public.users where id = tests.id('student')), 'Alice Chen', 'their name still shows beside their work');
select is((select count(*)::integer from jsonb_array_elements(public.generate_viva_package(tests.id('p')) -> 'people') x where x ->> 'left_at' is not null), 1, 'and in the viva package');
select tests.keep('token', token) from public.create_invite(tests.id('p'), tests.val('student_email'));
select tests.sign_in('student');
select lives_ok($$ select public.accept_invite(tests.val('token')) $$, 'they can be invited again');

-- ---- closing an account
select tests.sign_in('prof');
select tests.keep('solo', public.create_project('Solo', '', null, 'apa')::text);
select throws_ok($$ select public.close_my_account() $$, '23514', 'you supervise a project that others have worked in: delete it first', 'a professor cannot walk away from a student');
select tests.sign_in('student');
select lives_ok($$ select public.close_my_account() $$, 'a student can close their account');
select tests.as_owner();
select results_eq($$ select display_name, email, bio from public.users where id = tests.id('student') $$, $$ values ('Former member', null::text, '') $$, 'their name, address and profile are gone');
select is((select email from auth.users where id = tests.id('student'))::text, null, 'and their sign-in');
select isnt_empty($$ select 1 from public.section_steps where author_id = tests.id('student') $$, 'what they wrote stays');
select tests.sign_in('prof');
select public.delete_project(tests.id('p'));
select lives_ok($$ select public.close_my_account() $$, 'a professor can, once their shared projects are deleted');
select tests.as_owner();
select is_empty($$ select 1 from public.projects where id = tests.id('solo') $$, 'a project only they worked in goes too');
select isnt_empty($$ select 1 from public.projects where id = tests.id('p') $$, 'a shared one stays in the record');
select tests.sign_in('guest');
select lives_ok($$ select public.close_my_account() $$, 'a guest can too');
select tests.sign_in('anon');
select throws_ok($$ select public.close_my_account() $$, '42501', null, 'a visitor has nothing to close');

select * from finish();
rollback;
