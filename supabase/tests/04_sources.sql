-- Feature 2: adding and reviewing sources, and the private files behind them.
begin;
\ir setup.psql
select no_plan();

create function tests.new_path(p_project text) returns text language sql as
  $$ select tests.val(p_project) || '/' || gen_random_uuid() || '.pdf' $$;
create function tests.add(p_kind public.source_kind, p_link text, p_path text default null, p_title text default 'T') returns uuid language sql as
  $$ select public.add_source(tests.id('p'), p_kind, p_title, '', null, p_link, p_path) $$;

-- ---- files: who can store them
select results_eq($$ select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'sources' $$,
  $$ values (false, 20971520::bigint, array['application/pdf']) $$, 'the bucket is private and takes PDFs up to 20 MB');

select tests.keep('file', tests.new_path('p'));
select tests.sign_in('student');
select lives_ok($$ select tests.upload(tests.val('file')) $$, 'a member can store a file in the project');
select throws_ok(format('select tests.upload(%L)', path), '42501', null, 'a member can''t store ' || to_json(path))
from unnest(array[tests.new_path('q'), tests.val('p') || '/paper.pdf', gen_random_uuid() || '.pdf', upper(tests.new_path('p')), tests.val('p') || '/../' || tests.new_path('q'),
                  tests.new_path('p') || '.html', tests.new_path('p') || E'\n', 'paper.pdf']) path;
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('other', tests.new_path('p')) $$, null, null, 'or use another bucket');

select tests.as_owner();
create function tests.try_files(p_who text) returns setof text language plpgsql as $$
begin
  perform tests.sign_in(p_who);
  return next is((select count(*) from storage.objects where name = tests.val('file')), 0::bigint, p_who || ' can''t see the file');
  return next throws_ok($q$ select tests.upload(tests.new_path('p')) $q$, '42501', null, p_who || ' can''t store a file in the project');
end $$;
select tests.try_files(who) from unnest(array['outsider', 'other_student', 'guest', 'anon']) who;

-- Files can't be swapped or removed after a review. The setting is what the Storage API uses to delete.
select set_config('storage.allow_delete_query', 'true', true);
select tests.as_owner();
create function tests.files_fixed(p_who text) returns setof text language plpgsql as $$
begin
  perform tests.sign_in(p_who);
  return next is_empty($q$ update storage.objects set name = tests.new_path('p') where bucket_id = 'sources' returning 1 $q$, p_who || ' can''t replace a file');
  return next is_empty($q$ delete from storage.objects where bucket_id = 'sources' returning 1 $q$, p_who || ' can''t delete a file');
end $$;
select tests.files_fixed(who) from unnest(array['student', 'prof']) who;
select tests.sign_in('prof');
select is((select count(*) from storage.objects where name = tests.val('file')), 1::bigint, 'another member can see the file');

-- ---- adding
select throws_ok($$ select tests.add('pdf', null, tests.val('file')) $$, '23514', 'the uploaded file was not found', 'you can only list a file you stored yourself');
select tests.sign_in('student');
select tests.keep('pdf', tests.add('pdf', null, tests.val('file'), E'\u200b Soil microbes \u00a0')::text);
select results_eq($$ select title, kind::text, status::text, uploaded_by, file_path, review_note from public.sources where id = tests.id('pdf') $$,
  $$ values ('Soil microbes', 'pdf', 'pending', tests.id('student'), tests.val('file'), '') $$, 'a PDF source waits for review');
select throws_ok($$ select tests.add('pdf', null, tests.val('file')) $$, '23505', null, 'one file belongs to one source');
select throws_ok(format('select tests.add(''pdf'', null, %L)', path), '23514', 'the uploaded file was not found', 'no source for ' || coalesce(path, 'a missing file'))
from unnest(array[null, '', tests.new_path('p'), tests.new_path('q'), '../' || tests.val('file')]) path;
select throws_ok($$ select tests.add('url', 'https://example.org', tests.val('file')) $$, '23514', 'only a PDF source has a file');

select lives_ok($$ select tests.add('doi', 'https://doi.org/10.1038/s41586-020-2649-2') $$, 'a DOI');
select throws_ok(format('select tests.add(''doi'', %L)', link), '23514', 'that DOI is not valid', 'not a DOI: ' || left(coalesce(to_json(link)::text, 'null'), 60))
from unnest(array[null, '', '10.1038/x', 'http://doi.org/10.1038/x', 'https://doi.org/10.1038/', 'https://doi.org/10.1038/a b', 'https://doi.org.evil.test/10.1038/x', 'https://doi-org/10.1038/x']) link;

select lives_ok($$ select tests.add('url', 'https://example.org/paper?id=1') $$, 'a web address');
select throws_ok(format('select tests.add(''url'', %L)', link), '23514', null, 'not a web address: ' || left(coalesce(to_json(link)::text, 'null'), 60))
from unnest(array[null, '', 'example.org', 'javascript:alert(1)', E'java\nscript:alert(1)', 'data:text/html,x', 'ftp://example.org', 'https://', 'https:///path', E'javascript:alert(1)//\nhttps://example.org',
                  'https://example.org/' || repeat('x', 2000)]) link;

select throws_ok(format('select tests.add(''url'', ''https://example.org'', null, %L)', title), '23514', 'a source title must be 1 to 500 characters', 'title ' || n)
from unnest(array[null, '', E' \t\n', E'\u00a0\u200b', E'\u2060\u3000', repeat('x', 501)]) with ordinality as t (title, n);
select throws_ok($$ select public.add_source(tests.id('p'), 'url', 'T', repeat('x', 1001), null, 'https://example.org', null) $$, '23514', null, 'authors are limited');
select throws_ok(format('select public.add_source(tests.id(''p''), ''url'', ''T'', '''', %s, ''https://example.org'', null)', year), '23514', null, 'not a year: ' || year)
from unnest(array[-1, 0, 999, 2201]) year;
select throws_ok($$ select public.add_source(tests.id('p'), null, 'T', '', null, 'https://example.org', null) $$, '23502', null, 'a source has a kind');

-- ---- reviewing
select tests.as_owner();
create function tests.review(p_status public.source_status, p_note text) returns void language sql as
  $$ select public.review_source(tests.id('pdf'), p_status, p_note) $$;
select tests.sign_in('student');
select throws_ok(format('select tests.review(%L, ''note'')', s), '42501', 'only a professor on this project can review sources', 'a student can''t mark a source ' || s)
from unnest(array['approved', 'questioned']) s;

select tests.sign_in('prof');
select throws_ok(format('select tests.review(''questioned'', %L)', note), '23514', 'add a note so the student knows what to fix', 'questioning with blank note ' || n)
from unnest(array[null, '', '  ', E'\n\t', E'\u00a0\u200b', E'\ufeff']) with ordinality as t (note, n);
select throws_ok($$ select tests.review('pending', 'x') $$, '23514', 'choose approved or questioned');
select throws_ok($$ select tests.review(null, 'x') $$, '23514', 'choose approved or questioned');
select throws_ok($$ select tests.review('approved', repeat('x', 2001)) $$, '23514', null, 'a note is at most 2,000 characters');

select lives_ok($$ select tests.review('questioned', ' Which edition? ') $$, 'a professor can question a source');
select tests.sign_in('student');
select results_eq($$ select status::text, review_note, reviewed_by from public.sources where id = tests.id('pdf') $$,
  $$ values ('questioned', 'Which edition?', tests.id('prof')) $$, 'and the student sees why');
select tests.sign_in('prof');
select lives_ok($$ select tests.review('approved', null) $$, 'and approve it later, without a note');
select results_eq(
  $$ select event_type, actor_id, payload ->> 'to', payload ->> 'note' from public.activity_log where entity_id = tests.val('pdf') order by id $$,
  $$ values ('source.added', tests.id('student'), null, null), ('source.reviewed', tests.id('prof'), 'questioned', 'Which edition?'), ('source.reviewed', tests.id('prof'), 'approved', '') $$,
  'the log keeps every decision');

select tests.as_owner();
select * from finish();
rollback;
