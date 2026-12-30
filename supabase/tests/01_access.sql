-- What each kind of visitor can reach: tables, functions and direct writes.
begin;
\ir setup.psql
select no_plan();

-- One row of everything in project p.
select tests.sign_in('student');
select tests.keep('file', tests.val('p') || '/' || gen_random_uuid() || '.pdf');
select tests.upload(tests.val('file'));
select tests.keep('source', public.add_source(tests.id('p'), 'pdf', 'Paper', '', null, null, tests.val('file'))::text);
select public.save_section_steps(tests.id('p_section'), 0, 'c1', tests.steps(), tests.doc('hello'));
select tests.sign_in('prof');
select tests.keep('token', (select token from public.create_invite(tests.id('p'), 'someone@db.researchmate.test')));
select tests.as_owner();

-- ---- the whole surface, so that a new table or function can't slip through
select is_empty(
  $$ select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'p') and not relrowsecurity $$,
  'row level security is on for every table');
select is_empty(
  $$ select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'p', 'v', 'm')
     and (has_table_privilege('anon', oid, 'select, insert, update, delete, truncate, references, trigger') or has_any_column_privilege('anon', oid, 'select, insert, update')) $$,
  'signed-out visitors have no privilege on any table');
select is_empty(
  $$ select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'p', 'v', 'm')
     and (has_table_privilege('authenticated', oid, 'insert, update, delete, truncate, references, trigger') or has_any_column_privilege('authenticated', oid, 'insert')) $$,
  'signed-in people can only read tables');
select results_eq(
  $$ select (table_name || '.' || column_name)::text collate "default" from information_schema.column_privileges
     where table_schema = 'public' and grantee = 'authenticated' and privilege_type = 'UPDATE' order by 1 $$,
  array['projects.citation_style', 'projects.deadline', 'projects.description', 'projects.title', 'users.display_name'],
  '... apart from project settings and their own name');
select is_empty(
  $$ select proname from pg_proc where pronamespace = 'public'::regnamespace and has_function_privilege('anon', oid, 'execute') $$,
  'signed-out visitors can run no function');
select results_eq(
  $$ select proname::text collate "default" from pg_proc where pronamespace = 'public'::regnamespace and has_function_privilege('authenticated', oid, 'execute') order by proname $$,
  array['accept_invite', 'add_section', 'add_source', 'create_invite', 'create_project', 'get_invite_preview', 'has_project_role',
        'is_project_member', 'move_section', 'review_source', 'save_section_steps', 'set_section_status', 'shares_project_with',
        'source_file_project_id', 'topic_project_id', 'verify_activity_chain'],
  'signed-in people can run these functions and no others');
select is_empty(
  $$ select proname from pg_proc where pronamespace = 'public'::regnamespace and prosecdef and not coalesce(proconfig @> array['search_path=""'], false) $$,
  'every SECURITY DEFINER function pins its search_path');

-- ---- reading
select tests.as_owner();
create function tests.rows_seen(p_who text) returns table (tbl text, n bigint) language plpgsql as $$
begin
  perform tests.sign_in(p_who);
  return query
    select 'activity_log', count(*) from public.activity_log where project_id = tests.id('p')
    union all select 'invites', count(*) from public.invites where project_id = tests.id('p')
    union all select 'project_members', count(*) from public.project_members where project_id = tests.id('p')
    union all select 'projects', count(*) from public.projects where id = tests.id('p')
    union all select 'section_steps', count(*) from public.section_steps where project_id = tests.id('p')
    union all select 'sections', count(*) from public.sections where project_id = tests.id('p')
    union all select 'sources', count(*) from public.sources where project_id = tests.id('p')
    union all select 'users', count(*) from public.users where id in (tests.id('prof'), tests.id('student')) and id <> auth.uid();
end $$;

select is_empty(format($$ select * from tests.rows_seen(%L) where n > 0 $$, who), who || ' sees nothing of the project')
from unnest(array['outsider', 'other_student', 'guest']) who;
select is_empty($$ select * from tests.rows_seen('prof') where n = 0 $$, 'the professor sees a row in every table');
select results_eq($$ select tbl from tests.rows_seen('student') where n = 0 $$, array['invites'], 'the student sees everything but the invites');

select tests.sign_in('anon');
select throws_ok(format('select * from public.%I', tbl), '42501', null, 'anon can''t read ' || tbl)
from unnest(array['users', 'projects', 'project_members', 'invites', 'activity_log', 'sections', 'section_steps', 'sources']) tbl;

-- ---- calling functions on someone else's project
select tests.as_owner();
create function tests.refusals(p_who text) returns setof text language plpgsql as $$
declare v_call text;
begin
  perform tests.sign_in(p_who);
  foreach v_call in array array[
    $q$ public.create_invite(tests.id('p'), 'x@db.researchmate.test') $q$,
    $q$ public.accept_invite(tests.val('token')) $q$,
    $q$ public.verify_activity_chain(tests.id('p')) $q$,
    $q$ public.add_section(tests.id('p'), 'Mine') $q$,
    $q$ public.move_section(tests.id('p_section'), 1) $q$,
    $q$ public.save_section_steps(tests.id('p_section'), 1, 'c', tests.steps(), tests.doc('x')) $q$,
    $q$ public.set_section_status(tests.id('p_section'), 'drafting', 1) $q$,
    $q$ public.add_source(tests.id('p'), 'url', 'T', '', null, 'https://example.org', null) $q$,
    $q$ public.review_source(tests.id('source'), 'approved', '') $q$,
    -- internal functions
    $q$ public.log_activity(tests.id('p'), 'a.b', 'x', 'y') $q$,
    $q$ public.broadcast_project(tests.id('p'), 'steps', '{}') $q$,
    $q$ public.add_default_sections(tests.id('p')) $q$
  ] loop
    return next throws_ok('select ' || v_call, '42501', null, p_who || ' can''t call' || rtrim(v_call));
  end loop;
end $$;
select tests.refusals(who) from unnest(array['outsider', 'other_student', 'guest', 'anon']) who;

-- Members can't reach the internal functions either.
select tests.as_owner();
create function tests.internal_refusals(p_who text) returns setof text language plpgsql as $$
declare v_call text;
begin
  perform tests.sign_in(p_who);
  foreach v_call in array array[
    $q$ public.log_activity(tests.id('p'), 'a.b', 'x', 'y') $q$,
    $q$ public.broadcast_project(tests.id('p'), 'steps', '{}') $q$,
    $q$ public.add_default_sections(tests.id('p')) $q$
  ] loop
    return next throws_ok('select ' || v_call, '42501', null, p_who || ' can''t call' || rtrim(v_call));
  end loop;
end $$;
select tests.internal_refusals(who) from unnest(array['prof', 'student']) who;

-- A section that exists and one that doesn't look the same to an outsider.
select tests.sign_in('outsider');
select throws_ok($$ select public.move_section(tests.id('p_section'), 1) $$, '42501', 'section not found');
select throws_ok($$ select public.move_section(gen_random_uuid(), 1) $$, '42501', 'section not found');
select throws_ok($$ select public.review_source(tests.id('source'), 'approved', '') $$, '42501', 'source not found');
select throws_ok($$ select public.review_source(gen_random_uuid(), 'approved', '') $$, '42501', 'source not found');

-- ---- direct writes, even by the professor
select tests.as_owner();
create function tests.no_direct_writes(p_who text) returns setof text language plpgsql as $$
declare v_table text;
begin
  perform tests.sign_in(p_who);
  foreach v_table in array array['project_members', 'invites', 'activity_log', 'sections', 'section_steps', 'sources'] loop
    return next throws_ok(format('insert into public.%I default values', v_table), '42501', null, p_who || ' can''t insert into ' || v_table);
    return next throws_ok(format('update public.%I set project_id = project_id', v_table), '42501', null, p_who || ' can''t update ' || v_table);
    return next throws_ok(format('delete from public.%I', v_table), '42501', null, p_who || ' can''t delete from ' || v_table);
    return next throws_ok(format('truncate public.%I', v_table), '42501', null, p_who || ' can''t truncate ' || v_table);
  end loop;
  return next throws_ok('insert into public.projects default values', '42501', null, p_who || ' can''t insert a project');
  return next throws_ok('delete from public.projects', '42501', null, p_who || ' can''t delete projects');
  return next throws_ok('delete from public.users', '42501', null, p_who || ' can''t delete users');
end $$;
select tests.no_direct_writes(who) from unnest(array['prof', 'student', 'anon']) who;

select tests.as_owner();
select * from finish();
rollback;
