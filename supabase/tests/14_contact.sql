-- Messages from the contact page: only the server adds them, and nobody reads them through the API.
begin;
\ir setup.psql
select no_plan();

create function tests.send(p_email text, p_message text default 'Hello', p_name text default 'Ada') returns text language sql as
  $$ select format('select public.send_contact_message(%L, %L, %L)', p_name, p_email, p_message) $$;

create function tests.contact_refusals(p_who text) returns setof text language plpgsql as $$
begin
  perform tests.sign_in(p_who);
  return next throws_ok(tests.send('a@db.researchmate.test'), '42501', null, p_who || ' can''t add a message around the server');
  return next throws_ok('select * from public.contact_messages', '42501', null, p_who || ' can''t read messages');
  return next throws_ok('insert into public.contact_messages (name, email, message) values (''a'', ''a@b.cd'', ''x'')', '42501', null, p_who || ' can''t write in the table');
  perform tests.as_owner();
end $$;
select tests.contact_refusals(who) from unnest(array['anon', 'guest', 'student', 'prof']) who;

select tests.sign_in('server');
select lives_ok(tests.send(' Ada@DB.researchmate.test ', E'  Two\nlines \n', ' Ada '), 'the server adds a message');
select throws_ok(tests.send('a@db.researchmate.test', p_name => n), '23514', 'a name must be 1 to 120 characters', 'a name has 1 to 120 characters')
from unnest(array['', E' \n', repeat('n', 121), null]) n;
select throws_ok(tests.send(e), '23514', 'invalid email address', 'an answer needs an address')
from unnest(array['', 'ada', 'a@b', 'a b@c.de', repeat('a', 250) || '@b.cd', null]) e;
select throws_ok(tests.send('a@db.researchmate.test', m), '23514', 'a message must be 1 to 5,000 characters', 'a message has 1 to 5,000 characters')
from unnest(array['', E' \n', repeat('m', 5001), null]) m;

select lives_ok(tests.send('ada@db.researchmate.test'), 'message ' || i || ' from one address') from generate_series(2, 5) i;
select throws_ok(tests.send('ADA@db.researchmate.test'), '23514', 'too many messages were sent today, please try again tomorrow', 'a sixth in one day is refused');
select lives_ok(tests.send('ben@db.researchmate.test'), 'someone else can still write');

select tests.as_owner();
select results_eq($$ select name, email, message from public.contact_messages where message like 'Two%' $$,
  $$ values ('Ada', 'ada@db.researchmate.test', E'Two\nlines') $$, 'it is stored without the spaces around it');
update public.contact_messages set created_at = now() - interval '25 hours' where email = 'ada@db.researchmate.test';
select tests.sign_in('server');
select lives_ok(tests.send('ada@db.researchmate.test'), 'the next day it works again');
select tests.as_owner();
insert into public.contact_messages (name, email, message) select 'x', i || '@db.researchmate.test', 'x' from generate_series(1, 200) i;
select tests.sign_in('server');
select throws_ok(tests.send('new@db.researchmate.test'), '23514', 'too many messages were sent today, please try again tomorrow', 'the whole site takes 200 a day');

select * from finish();
rollback;
