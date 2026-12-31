-- Limits, corrections, names, and what is waiting for a professor.
begin;
\ir setup.psql
select no_plan();

create function tests.nested(p_depth integer) returns jsonb language plpgsql immutable as $$
declare v jsonb := '{"type":"paragraph","content":[{"type":"text","text":"x"}]}';
begin
  for i in 1..p_depth loop v := jsonb_build_object('type', 'blockquote', 'content', jsonb_build_array(v)); end loop;
  return jsonb_build_object('type', 'doc', 'content', jsonb_build_array(v));
end $$;

-- ---- limits
select tests.sign_in('student');
select throws_ok($$ select public.save_section_steps(tests.id('p_section'), 0, 'c', tests.steps(), tests.nested(200)) $$, '23514', 'that edit is not valid or is too large', 'a deeply nested document is refused');
select lives_ok($$ select public.save_section_steps(tests.id('p_section'), 0, 'c', tests.steps(), tests.nested(12)) $$, 'ordinary nesting is fine');
select throws_ok($$ select public.open_comment_thread(gen_random_uuid(), tests.id('p_section'), 1, 'c', tests.steps(), tests.nested(200), 'hi') $$, '23514', 'that edit is not valid or is too large', 'nor through a comment');
select throws_ok($$ select public.spend(1) $$, '42501', null, 'a browser cannot call the counter');
select throws_ok($$ select * from public.daily_use $$, '42501', null, 'or read it');
select tests.as_owner();
select isnt_empty($$ select 1 from public.daily_use where user_id = tests.id('student') and bytes > 500 $$, 'what someone adds is counted');
update public.daily_use set bytes = 99999999 where user_id = tests.id('student');
select tests.sign_in('student');
select throws_ok($$ select tests.write(tests.doc('more')) $$, '23514', 'you have reached today''s limit, carry on tomorrow', 'and stops at the daily limit');
select tests.as_owner();
delete from public.daily_use;

select tests.sign_in('guest');
select lives_ok($$ select tests.keep('g' || i, public.create_project('G' || i, '', null, 'apa')::text) from generate_series(1, 5) i $$, 'a guest can create five projects');
select throws_ok($$ select public.create_project('G6', '', null, 'apa') $$, '23514', 'you have reached the most projects one account can create', 'but not six');
select lives_ok($$ select public.create_invite(tests.id('g1'), 'a' || i || '@x.test') from generate_series(1, 5) i $$, 'and send five invites a day');
select throws_ok($$ select public.create_invite(tests.id('g1'), 'a6@x.test') $$, '23514', 'you have sent the most invites allowed in a day', 'but not six');
select throws_ok($$ select tests.upload(tests.val('g1') || '/' || gen_random_uuid() || '.pdf') $$, '42501', null, 'a guest cannot store files');
select tests.sign_in('student');
select lives_ok($$ select tests.upload(tests.val('p') || '/' || gen_random_uuid() || '.pdf') from generate_series(1, 3) $$, 'a signed-in member can');
select tests.as_owner();
update storage.objects set metadata = '{"size": 250000000}' where owner_id = tests.val('student');
select tests.sign_in('student');
select throws_ok($$ select tests.upload(tests.val('p') || '/' || gen_random_uuid() || '.pdf') $$, '42501', null, 'up to a total size');

-- ---- invites
select tests.sign_in('prof');
select tests.keep('token', token), tests.keep('invite', invite_id::text) from public.create_invite(tests.id('p'), tests.val('outsider_email'));
select tests.sign_in('student');
select throws_ok($$ select public.cancel_invite(tests.id('invite')) $$, '42501', 'invite not found', 'a student cannot cancel an invite');
select tests.sign_in('prof');
select lives_ok($$ select public.cancel_invite(tests.id('invite')) $$, 'a professor can');
select tests.sign_in('outsider');
select throws_ok($$ select public.accept_invite(tests.val('token')) $$, '23514', 'invite has expired', 'and it no longer works');

-- ---- sources
select tests.sign_in('student');
select tests.keep('source', public.add_source(tests.id('p'), 'url', 'Tpyo', '', 1999, 'https://example.org/a', null)::text);
select tests.sign_in('prof');
select public.review_source(tests.id('source'), 'approved', '');
select tests.sign_in('outsider');
select throws_ok($$ select public.edit_source(tests.id('source'), 'x', '', null, 'https://example.org/a') $$, '42501', 'source not found', 'an outsider cannot edit a source');
select throws_ok($$ select public.withdraw_source(tests.id('source'), true) $$, '42501', 'source not found', 'or withdraw it');
select tests.sign_in('student');
select lives_ok($$ select public.edit_source(tests.id('source'), 'Typo', 'A. Uthor', 1999, 'https://example.org/a') $$, 'a member can correct a source');
select results_eq($$ select title, status::text, reviewed_by from public.sources where id = tests.id('source') $$, $$ values ('Typo', 'pending', null::uuid) $$, 'which then needs a new review');
select throws_ok($$ select public.edit_source(tests.id('source'), 'Typo', '', 1999, 'javascript:alert(1)') $$, '23514', null, 'only to a web address');
select public.withdraw_source(tests.id('source'), true);
select throws_ok($$ select public.edit_source(tests.id('source'), 'Again', '', 1999, 'https://example.org/a') $$, '23514', 'put this source back before changing it');
select public.withdraw_source(tests.id('source'), false);
select results_eq($$ select event_type from public.activity_log where entity_id = tests.val('source') order by id $$,
  array['source.added', 'source.reviewed', 'source.edited', 'source.withdrawn', 'source.put_back'], 'all of it is logged');

-- ---- sections
select tests.keep('blank', public.add_section(tests.id('p'), 'Apendix')::text);
select lives_ok($$ select public.rename_section(tests.id('blank'), ' Appendix ') $$, 'a member can rename a section');
select throws_ok($$ select public.rename_section(tests.id('blank'), ' ') $$, '23514', 'a section title must be 1 to 120 characters');
select throws_ok($$ select public.remove_section(tests.id('p_section')) $$, '23514', 'only a section that has never been written in can be removed', 'a written section stays');
select public.move_section(tests.id('blank'), 1);
select lives_ok($$ select public.remove_section(tests.id('blank')) $$, 'an empty one can go');
select results_eq($$ select position from public.sections where project_id = tests.id('p') order by position $$, $$ select generate_series(1, 8) $$, 'and the rest close up');
select tests.sign_in('outsider');
select throws_ok($$ select public.rename_section(tests.id('p_section'), 'x') $$, '42501', 'section not found', 'outsiders can do neither');
select throws_ok($$ select public.remove_section(tests.id('p_section')) $$, '42501', 'section not found');

-- ---- names
select tests.sign_in('student');
select throws_ok($$ update public.users set display_name = 'x' where id = auth.uid() $$, '42501', null, 'names change only through the function');
select lives_ok($$ select public.set_display_name('  Alice Chen ') $$, 'someone can set their name');
select results_eq($$ select payload ->> 'to' from public.activity_log where project_id = tests.id('p') and event_type = 'member.renamed' $$, array['Alice Chen'], 'and their projects record it');
select throws_ok($$ select public.set_display_name(' ') $$, '23514', 'a name must be 1 to 120 characters');

-- ---- waiting
select tests.write(tests.doc('Ready'));
select public.set_section_status(tests.id('p_section'), 'ready_for_review', (tests.section()).version);
select tests.sign_in('prof');
select results_eq($$ select kind, waiting from public.waiting_for_me() where project_id = tests.id('p') order by kind $$, $$ values ('section', 1), ('source', 1) $$, 'a professor sees what is waiting');
select tests.sign_in('student');
select is_empty($$ select * from public.waiting_for_me() $$, 'a student has nothing to decide');

-- ---- being forgotten
select throws_ok($$ select public.erase_person(tests.id('prof')) $$, '42501', null, 'nobody can erase someone from a browser');
select tests.as_owner();
select lives_ok($$ select public.erase_person(tests.id('student')) $$, 'the owner can');
select results_eq($$ select display_name, email from public.users where id = tests.id('student') $$, $$ values ('Former member', null::text) $$);
select is_empty($$ select * from public.activity_log where payload::text like '%Former member%' $$, 'without writing the old name anywhere new');
select tests.sign_in('server');
select is_empty($$ select * from public.verify_activity_chain(tests.id('p')) $$, 'and the log still verifies');

select * from finish();
rollback;
