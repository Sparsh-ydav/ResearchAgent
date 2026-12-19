-- Allow anonymous (guest) Supabase users, who have no email address.
-- Sign-in is temporarily optional: the app gives each visitor an anonymous session so RLS still
-- has an auth.uid() to work with. Invites stay bound to an email, so guests can't accept them.

alter table public.users alter column email drop not null;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.users (id, email, display_name)
  values (
    new.id,
    lower(new.email),
    coalesce(
      new.raw_user_meta_data ->> 'display_name',
      split_part(new.email, '@', 1),
      'Guest ' || left(new.id::text, 4)
    )
  )
  -- Fires on email changes too (e.g. a guest upgraded with auth.updateUser), keeping the mirror in step.
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;
