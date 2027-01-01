-- Messages from the contact page, for the person who runs the site. They read them in Supabase's table
-- editor. Nobody can read them through the API, and only the app's server can add one.

create table public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 120),
  email text not null check (char_length(email) <= 254),
  message text not null check (char_length(message) between 1 and 5000)
);
create index contact_messages_created_at on public.contact_messages (created_at);

alter table public.contact_messages enable row level security; -- and no policy: closed to everyone
revoke all on public.contact_messages from anon, authenticated;

create or replace function public.send_contact_message(p_name text, p_email text, p_message text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''), E' \t\r\n');
  v_email text := lower(btrim(coalesce(p_email, ''), E' \t\r\n'));
  v_message text := btrim(coalesce(p_message, ''), E' \t\r\n');
begin
  if char_length(v_name) not between 1 and 120 then
    raise exception 'a name must be 1 to 120 characters' using errcode = 'check_violation';
  end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or char_length(v_email) > 254 then
    raise exception 'invalid email address' using errcode = 'check_violation';
  end if;
  if char_length(v_message) not between 1 and 5000 then
    raise exception 'a message must be 1 to 5,000 characters' using errcode = 'check_violation';
  end if;

  -- Anyone can write, so nobody may fill the database: 5 messages a day from one address, 200 in all.
  perform pg_advisory_xact_lock(hashtextextended('contact', 0));
  if (select count(*) >= 200 or count(*) filter (where email = v_email) >= 5
      from public.contact_messages where created_at > now() - interval '1 day') then
    raise exception 'too many messages were sent today, please try again tomorrow' using errcode = 'check_violation';
  end if;

  insert into public.contact_messages (name, email, message) values (v_name, v_email, v_message);
end;
$$;

revoke execute on function public.send_contact_message(text, text, text) from public, anon, authenticated;
grant execute on function public.send_contact_message(text, text, text) to service_role;
