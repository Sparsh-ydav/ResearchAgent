-- Development seed: 1 professor, 2 students, 1 project with sample history.
-- Applied by `supabase db reset`. Never run against production.
--
--   prof.ada@researchmate.test   professor on "Soil Microbiome Resilience"
--   alice@researchmate.test      student on that project
--   bob@researchmate.test        student with a pending invite (not a member yet), so you can
--                                check isolation and walk through the accept flow:
--                                http://localhost:3000/invite/seed-dev-invite-token-bob
--
-- Sign in with any of these emails; the magic link arrives in Mailpit at http://127.0.0.1:54324.
--
-- History is written through the same functions the app uses, so every activity_log row is part
-- of a valid hash chain. Timestamps are the time of seeding (the chain trigger won't backdate).

-- ---------------------------------------------------------------------------
-- Auth users (the on_auth_user_created trigger fills public.users)
-- ---------------------------------------------------------------------------

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change, email_change_token_new
)
values
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated',
   'prof.ada@researchmate.test', '', now(), '{"provider":"email","providers":["email"]}',
   '{"display_name":"Prof. Ada Lovelace"}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '22222222-2222-4222-8222-222222222222', 'authenticated', 'authenticated',
   'alice@researchmate.test', '', now(), '{"provider":"email","providers":["email"]}',
   '{"display_name":"Alice Chen"}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '33333333-3333-4333-8333-333333333333', 'authenticated', 'authenticated',
   'bob@researchmate.test', '', now(), '{"provider":"email","providers":["email"]}',
   '{"display_name":"Bob Okafor"}', now(), now(), '', '', '', '');

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text,
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
       'email', now(), now(), now()
from auth.users u
where u.email like '%@researchmate.test';

-- ---------------------------------------------------------------------------
-- Project history, acted out as each user
-- ---------------------------------------------------------------------------

do $$
declare
  v_prof    constant uuid := '11111111-1111-4111-8111-111111111111';
  v_alice   constant uuid := '22222222-2222-4222-8222-222222222222';
  v_project uuid;
  v_invite  record;
begin
  -- Professor creates the project and invites Alice.
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_prof, 'role', 'authenticated')::text, true);

  v_project := public.create_project(
    'Soil Microbiome Resilience Under Drought',
    'MSc thesis examining how soil microbial communities recover after repeated drought cycles.',
    (current_date + interval '120 days')::date,
    'apa'
  );

  select * into v_invite from public.create_invite(v_project, 'alice@researchmate.test');

  update public.projects
  set deadline = (current_date + interval '150 days')::date
  where id = v_project;

  -- Alice accepts.
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_alice, 'role', 'authenticated')::text, true);
  perform public.accept_invite(v_invite.token);

  -- Professor invites Bob with a fixed, documented dev token so the accept flow can be demoed.
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_prof, 'role', 'authenticated')::text, true);
  insert into public.invites (id, project_id, email, token_hash, created_by)
  values ('44444444-4444-4444-8444-444444444444', v_project, 'bob@researchmate.test',
          encode(extensions.digest('seed-dev-invite-token-bob', 'sha256'), 'hex'), v_prof);
  perform public.log_activity(v_project, 'invite.created', 'invite', '44444444-4444-4444-8444-444444444444',
    jsonb_build_object('email', 'bob@researchmate.test'));

  perform set_config('request.jwt.claims', '', true);
end;
$$;
