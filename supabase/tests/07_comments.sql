-- Feature 3: comments anchored to the text.
begin;
\ir setup.psql
select no_plan();

-- "Soil is dry." with "dry" at 15 to 18, with "is" in bold and a link, under a heading, and an empty paragraph.
create function tests.start(p_dry jsonb default tests.words('dry')) returns jsonb language sql as $$
  select tests.paper(
    '{"type": "heading", "attrs": {"level": 2}, "content": [{"type": "text", "text": "Soil"}]}',
    tests.para(tests.words('Soil '), tests.words('is ', '{"type": "bold"}'), p_dry, tests.words('.', '{"type": "link", "attrs": {"href": "https://example.org"}}')),
    '{"type": "paragraph"}')
$$;
create function tests.anchored(variadic p_marks jsonb[]) returns jsonb language sql as $$ select tests.start(tests.words('dry', variadic p_marks)) $$;
create function tests.open(p_id uuid, p_content jsonb, p_body text default 'Why?', p_steps jsonb default null, p_base integer default null) returns jsonb language sql as $$
  select public.open_comment_thread(p_id, tests.id('p_section'), coalesce(p_base, (tests.section()).version), 'c', coalesce(p_steps, tests.mark_step('comment', p_id, 'addMark', 15, 18)), p_content, p_body)
$$;
select tests.keep(k, gen_random_uuid()::text) from unnest(array['t1', 't2', 't3', 't4']) k;
select tests.write(tests.start());

-- ---- positions, as ProseMirror itself gives them for this document
select tests.as_owner();
create function tests.varied() returns jsonb language sql as $q$ select '{"type":"doc","content":[
  {"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Café 🧪"}]},
  {"type":"paragraph"},
  {"type":"blockquote","content":[{"type":"paragraph","content":[{"type":"text","text":"a"},{"type":"hardBreak"},{"type":"text","text":"👩‍👩‍👧"}]}]},
  {"type":"bulletList","content":[{"type":"listItem","content":[
    {"type":"paragraph","content":[{"type":"text","text":"one"}]},
    {"type":"orderedList","attrs":{"start":1,"type":null},"content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"漢 "},{"type":"text","marks":[{"type":"bold"}],"text":"x"}]}]}]}]}]},
  {"type":"paragraph","content":[{"type":"text","text":"end"}]}]}'::jsonb $q$;
select results_eq($$ select from_pos, to_pos, coalesce(node ->> 'text', '') from public.inline_nodes(tests.varied()) $$,
  $$ values (1, 8, 'Café 🧪'), (13, 14, 'a'), (14, 15, ''), (15, 23, '👩‍👩‍👧'), (28, 31, 'one'), (35, 37, '漢 '), (37, 38, 'x'), (44, 47, 'end') $$,
  'headings, empty paragraphs, quotes, line breaks, nested lists and emoji are counted as ProseMirror does');
select is(public.node_size(tests.varied()), 50, 'and so is the whole document');
select tests.keep('v', gen_random_uuid()::text);
create function tests.varied_marked() returns jsonb language sql as $$
  select jsonb_set(jsonb_set(jsonb_set(tests.varied(), '{content,2,content,0,content,1,marks}', m), '{content,2,content,0,content,2,marks}', m), '{content,3,content,0,content,0,content,0,marks}', m)
  from (select jsonb_build_array(tests.mark('comment', tests.id('v'))) m) x
$$;
create function tests.varied_step(p_from integer, p_to integer) returns jsonb language sql as $$ select tests.mark_step('comment', tests.id('v'), 'addMark', p_from, p_to) $$;
select ok(public.steps_add_comment(tests.varied_step(14, 23) || tests.varied_step(28, 31), tests.varied_marked(), tests.id('v')), 'a comment across blocks, a step for each');
select ok(public.steps_add_comment(tests.varied_step(14, 31), tests.varied_marked(), tests.id('v')), 'or one step over both, after someone splits the paragraph');
select ok(not public.steps_add_comment(tests.varied_step(14, 36), tests.varied_marked(), tests.id('v')), 'but not one that goes into other words');
select ok(not public.steps_add_comment(tests.varied_step(14, 23), tests.varied_marked(), tests.id('v')), 'or leaves some out');

-- ---- opening a thread
select tests.sign_in('prof');
select tests.keep('before', to_jsonb(tests.section())::text);
select is(tests.open(tests.id('t1'), tests.anchored(tests.mark('comment', tests.id('t1'))), E'\u00a0Why?\n'), '{"status": "saved", "version": 2}'::jsonb, 'a professor can comment on a passage');
select results_eq($$ select quoted_text, created_by, resolved_at, section_id from public.comment_threads where id = tests.id('t1') $$,
  $$ values ('dry', tests.id('prof'), null::timestamptz, tests.id('p_section')) $$, 'the thread keeps the quoted words');
select results_eq($$ select author_id, body from public.comments where thread_id = tests.id('t1') $$, $$ values (tests.id('prof'), 'Why?') $$, 'and the comment, trimmed');
select is((select author_id from public.section_steps where section_id = tests.id('p_section') and version = 2), tests.id('prof'), 'the mark is a step like any other');
select is(to_jsonb(tests.section()) - array['content', 'version', 'steps_hash'], tests.val('before')::jsonb - array['content', 'version', 'steps_hash'],
  'a comment changes neither the status, the word count nor who edited last');
select is(tests.open(tests.id('t1'), tests.anchored(tests.mark('comment', tests.id('t1'))), 'Why?', null, 1), '{"status": "saved", "version": 2}'::jsonb, 'sending it again after a lost reply is safe');
select is((select count(*) from public.comments where thread_id = tests.id('t1')), 1::bigint, 'and adds nothing');
select is(tests.open(tests.id('t2'), tests.start(), 'x', null, 1), '{"status": "conflict", "version": 2}'::jsonb, 'a comment on an older version is a conflict');

-- ---- a comment can carry nothing else (the professor can't write in the paper)
select tests.as_owner();
create function tests.both() returns jsonb language sql as $$ select tests.anchored(tests.mark('comment', tests.id('t1')), tests.mark('comment', tests.id('t2'))) $$;
create function tests.smuggle(p_label text, p_content jsonb, p_steps jsonb default null) returns text language sql as $$
  select throws_ok(format('select tests.open(tests.id(''t2''), %L, ''x'', %L)', p_content, p_steps), '23514', 'select some text to comment on', 'refused: ' || p_label)
$$;
select tests.sign_in('prof');
select tests.smuggle(label, content) from (values
  ('no mark at all', tests.anchored(tests.mark('comment', tests.id('t1')))),
  ('someone else''s mark removed', tests.anchored(tests.mark('comment', tests.id('t2')))),
  ('a changed word', replace(tests.both()::text, 'dry', 'wet')::jsonb),
  ('a changed space', replace(tests.both()::text, 'Soil ', 'Soil  ')::jsonb),
  ('a changed link', replace(tests.both()::text, 'example.org', 'evil.test')::jsonb),
  ('a changed heading', replace(tests.both()::text, '"level": 2', '"level": 3')::jsonb),
  ('removed bold', replace(tests.both()::text, 'bold', 'italic')::jsonb),
  ('a removed empty paragraph', tests.both() #- '{content,2}'),
  ('an added property', tests.both() || '{"extra": "text"}'),
  ('added words with no text node', jsonb_set(tests.both(), '{content,2}', '{"type": "paragraph", "attrs": {"note": "hello"}}')),
  ('an empty document', '{"type": "doc"}'),
  ('null', null)
) bad (label, content);
select tests.smuggle('steps: ' || label, tests.both(), steps) from (values
  ('none', '[]'::jsonb),
  ('not a list', '{}'),
  ('typing', tests.replace_step(15, 18, tests.words('hello'))),
  ('typing after the mark', tests.mark_step('comment', tests.id('t2'), 'addMark', 15, 18) || tests.replace_step(15, 18, tests.words('hello'))),
  ('another mark', tests.mark_step('bold', tests.id('t2'), 'addMark', 15, 18)),
  ('a suggestion', tests.mark_step('suggestion', tests.id('t2'), 'addMark', 15, 18)),
  ('another thread''s mark', tests.mark_step('comment', tests.id('t1'), 'addMark', 15, 18)),
  ('removing a mark', tests.mark_step('comment', tests.id('t2'), 'removeMark', 15, 18)),
  ('too few words', tests.mark_step('comment', tests.id('t2'), 'addMark', 15, 17)),
  ('too many words', tests.mark_step('comment', tests.id('t2'), 'addMark', 14, 18)),
  ('other words as well', tests.mark_step('comment', tests.id('t2'), 'addMark', 15, 18) || tests.mark_step('comment', tests.id('t2'), 'addMark', 1, 3)),
  ('past the end', tests.mark_step('comment', tests.id('t2'), 'addMark', 15, 18) || tests.mark_step('comment', tests.id('t2'), 'addMark', 30, 99)),
  ('backwards', tests.mark_step('comment', tests.id('t2'), 'addMark', 18, 15)),
  ('half a character', jsonb_set(tests.mark_step('comment', tests.id('t2'), 'addMark', 15, 18), '{0,from}', '14.5')),
  ('no positions', tests.mark_step('comment', tests.id('t2')) #- '{0,from}'),
  ('something extra', jsonb_set(tests.mark_step('comment', tests.id('t2'), 'addMark', 15, 18), '{0,slice}', '{"content": []}'))
) bad (label, steps);
select throws_ok($$ select tests.open(null, tests.both()) $$, '23514', 'select some text to comment on', 'refused: no id');
select throws_ok(format('select tests.open(tests.id(''t2''), tests.both(), %L)', body), '23514', 'a comment must be 1 to 5,000 characters', 'blank or long comment ' || n)
from unnest(array[null, '', E' \n\u200b\u00a0', repeat('x', 5001)]) with ordinality t (body, n);
select is((tests.section()).version, 2, 'nothing refused leaves a trace');
select is(tests.open(tests.id('t2'), tests.both()) ->> 'status', 'saved', 'a second thread can overlap the first');
select throws_ok($$ select public.open_comment_thread(tests.id('t2'), (select id from public.sections where project_id = tests.id('p') and position = 3), 0, 'c', tests.mark_step('comment', tests.id('t2')), tests.start(), 'x') $$,
  '23514', null, 'a thread belongs to one section');

-- A mark that splits a word's text in three is still only a mark.
select tests.write(tests.doc('One two three.'));
select tests.sign_in('student');
select is(tests.open(tests.id('t3'), tests.paper(tests.para(tests.words('One '), tests.words('two', tests.mark('comment', tests.id('t3'))), tests.words(' three.'))), 'x', tests.mark_step('comment', tests.id('t3'), 'addMark', 5, 8)) ->> 'status', 'saved', 'a student can comment too');
select tests.write(tests.paper(tests.para(tests.words('One '), tests.words(E'\u00a0 ', tests.mark('comment', tests.id('t4'))))));
select throws_ok($$ select tests.open(tests.id('t4'), (tests.section()).content) $$, '23514', 'select some text to comment on', 'spaces alone can''t be commented on');

-- ---- annotations don't reopen an approval; anything more does
select tests.write(tests.start());
select tests.sign_in('prof');
select public.set_section_status(tests.id('p_section'), 'approved', (tests.section()).version);
select tests.write(tests.anchored(tests.mark('suggestion', tests.id('t4'))), tests.mark_step('suggestion', tests.id('t4')));
select is((tests.section()).status::text, 'approved', 'marking a passage leaves the section approved');
select tests.write(tests.start(), tests.mark_step('suggestion', tests.id('t4'), 'removeMark'));
select is((tests.section()).status::text, 'approved', 'and so does removing the mark');
savepoint approved;
select tests.write(replace(tests.start()::text, 'example.org', 'other.org')::jsonb, tests.mark_step('comment', tests.id('t4')));
select is((tests.section()).status::text, 'drafting', 'an edit posing as a mark reopens it, even if only a link changed');
rollback to approved;
select tests.write(tests.start(), tests.mark_step('bold', tests.id('t4')));
select is((tests.section()).status::text, 'drafting', 'formatting reopens it');

-- ---- replies, resolving and reopening
select tests.sign_in('student');
select lives_ok($$ select public.reply_to_thread(tests.id('t1'), ' Because it did not rain. ') $$, 'the other person can reply');
select throws_ok(format('select public.reply_to_thread(tests.id(''t1''), %L)', body), '23514', 'a comment must be 1 to 5,000 characters', 'blank or long reply ' || n)
from unnest(array[null, '', E'\u200b', repeat('x', 5001)]) with ordinality t (body, n);
select tests.sign_in('prof');
select public.set_thread_resolved(tests.id('t1'), true);
select public.set_thread_resolved(tests.id('t1'), true);
select public.set_thread_resolved(tests.id('t1'), null);
select results_eq($$ select resolved_by, resolved_at is not null from public.comment_threads where id = tests.id('t1') $$, $$ values (tests.id('prof'), true) $$, 'a thread can be resolved');
select tests.sign_in('student');
select throws_ok($$ select public.reply_to_thread(tests.id('t1'), 'x') $$, '23514', 'reopen this thread to reply');
select public.set_thread_resolved(tests.id('t1'), false);
select lives_ok($$ select public.reply_to_thread(tests.id('t1'), 'One more thing') $$, 'and reopened');
select results_eq(
  $$ select event_type, actor_id, coalesce(payload ->> 'body', '') from public.activity_log where entity_id = tests.val('t1') order by id $$,
  $$ values ('comment.thread_opened', tests.id('prof'), 'Why?'), ('comment.replied', tests.id('student'), 'Because it did not rain.'), ('comment.resolved', tests.id('prof'), ''),
            ('comment.reopened', tests.id('student'), ''), ('comment.replied', tests.id('student'), 'One more thing') $$, 'the log keeps all of it, once');

select tests.write(tests.doc('All new.'));
select is((select quoted_text from public.comment_threads where id = tests.id('t1')), 'dry', 'the thread and its quote outlive the words');

-- ---- unread comments
select tests.as_owner();
create function tests.unread(p_who text, p_thread text default 't1') returns integer language plpgsql as $$
begin
  perform tests.sign_in(p_who);
  return coalesce((select unread from public.unread_comments() where thread_id = tests.id(p_thread)), 0);
end $$;
select is(tests.unread('prof'), 2, 'the student''s replies are unread for the professor');
select is(tests.unread('student'), 1, 'and only the professor''s comment for the student');
select public.mark_thread_read(tests.id('t1'));
select is(tests.unread('student'), 0, 'until it is read');
select is(tests.unread('student', 't2'), 1, 'which leaves other threads unread');
select is(tests.unread('prof'), 2, 'and the professor''s count alone');
select is_empty($$ select 1 from public.comment_reads $$, 'nobody can see what others have read');
select public.reply_to_thread(tests.id('t1'), 'Thanks');
select is(tests.unread('student'), 1, 'a new reply is unread again');
select is_empty($$ select 1 from public.activity_log where event_type like '%.read%' $$, 'reading isn''t logged');

-- A reply that was being written while the thread was read is saved with an earlier time than the reading.
select tests.sign_in('student');
select public.mark_thread_read(tests.id('t1'));
select tests.as_owner();
select ok((select read_at from public.comment_reads where user_id = tests.id('student') and thread_id = tests.id('t1')) = (select max(created_at) from public.comments where thread_id = tests.id('t1')),
  'a thread is read up to its newest comment, not up to now, so such a reply still counts');

select * from finish();
rollback;
