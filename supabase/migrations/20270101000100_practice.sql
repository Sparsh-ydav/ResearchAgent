-- A practice project: someone sees what writing as a student is like, without an invite. It is a
-- real project that the caller is the only student on. Its professor is made up, one for everybody.

alter table public.projects add column practice boolean not null default false;

create or replace function public.sample_professor()
returns uuid language sql immutable set search_path = ''
as $$ select '00000000-0000-4000-8000-000000000001'::uuid $$;

-- Without an address, a password or an identity, nobody can sign in as this account. The empty
-- strings are what Supabase Auth itself writes: it can't read accounts that have null there.
insert into auth.users (instance_id, id, aud, role, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new)
values ('00000000-0000-0000-0000-000000000000', public.sample_professor(), 'authenticated', 'authenticated', '{}',
        '{"display_name": "Sample professor"}', now(), now(), '', '', '', '')
on conflict (id) do nothing;
update public.users set bio = 'A made-up professor, for practice projects. Nobody reads what you write in one.' where id = public.sample_professor();

-- As before, and a practice project belongs to its student alone.
create or replace function public.only_mine(p_project_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.project_members m join public.projects p on p.id = m.project_id
                 where m.project_id = p_project_id and m.user_id = auth.uid() and (m.role = 'professor' or p.practice))
    and not exists (select 1 from public.project_members m join public.projects p on p.id = m.project_id
                    where m.project_id = p_project_id and m.user_id <> auth.uid() and not (p.practice and m.user_id = public.sample_professor()))
    and not exists (select 1 from public.activity_log a join public.projects p on p.id = a.project_id
                    where a.project_id = p_project_id and a.actor_id <> auth.uid() and not (p.practice and a.actor_id = public.sample_professor()));
$$;

-- Opens the caller's practice project, making it the first time.
create or replace function public.start_practice()
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_professor constant uuid := public.sample_professor();
  v_title constant text := 'Practice: Can a machine think?';
  v_titles constant text[] := array['Abstract', 'Introduction', 'Literature Review', 'Methodology',
                                    'Results', 'Discussion', 'Conclusion', 'References'];
  v_id uuid;
  v_source uuid;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = 'insufficient_privilege'; end if;
  perform pg_advisory_xact_lock(hashtextextended('practice:' || v_uid::text, 0)); -- two tabs, one project

  select p.id into v_id from public.projects p join public.project_members m on m.project_id = p.id
  where m.user_id = v_uid and p.practice and p.deleted_at is null limit 1;
  if found then return v_id; end if;

  insert into public.projects (title, description, deadline, citation_style, created_by, practice)
  values (v_title, 'Argue for or against, in about 600 words. Turing’s paper from 1950 is in your sources: start there, and cite it.',
          current_date + 28, 'apa', v_professor, true)
  returning id into v_id;
  insert into public.project_members (project_id, user_id, role) values (v_id, v_professor, 'professor');
  insert into public.sections (project_id, title, position, created_by, word_goal)
  select v_id, t.title, t.i, v_professor, case t.title when 'Introduction' then 150 when 'Discussion' then 300 when 'Conclusion' then 100 end
  from unnest(v_titles) with ordinality as t (title, i);
  insert into public.sources (project_id, kind, title, authors, year, link, uploaded_by, status, review_note, reviewed_by, reviewed_at)
  values (v_id, 'doi', 'Computing machinery and intelligence', 'Turing, A. M.', 1950, 'https://doi.org/10.1093/mind/LIX.236.433',
          v_professor, 'approved', 'Read the first and the last section closely.', v_professor, now())
  returning id into v_source;

  insert into public.activity_log (project_id, actor_id, event_type, entity_type, entity_id, payload, prev_hash, hash)
  values (v_id, v_professor, 'project.created', 'project', v_id::text, jsonb_build_object('title', v_title, 'deadline', current_date + 28, 'citation_style', 'apa'), '', '');
  insert into public.activity_log (project_id, actor_id, event_type, entity_type, entity_id, payload, prev_hash, hash)
  values (v_id, v_professor, 'section.defaults_added', 'project', v_id::text, jsonb_build_object('titles', to_jsonb(v_titles)), '', '');
  insert into public.activity_log (project_id, actor_id, event_type, entity_type, entity_id, payload, prev_hash, hash)
  values (v_id, v_professor, 'source.added', 'source', v_source::text, jsonb_build_object('kind', 'doi', 'title', 'Computing machinery and intelligence',
          'link', 'https://doi.org/10.1093/mind/LIX.236.433', 'file_path', null), '', '');
  insert into public.activity_log (project_id, actor_id, event_type, entity_type, entity_id, payload, prev_hash, hash)
  values (v_id, v_professor, 'source.reviewed', 'source', v_source::text, jsonb_build_object('title', 'Computing machinery and intelligence',
          'from', 'pending', 'to', 'approved', 'note', 'Read the first and the last section closely.'), '', '');

  insert into public.project_members (project_id, user_id, role) values (v_id, v_uid, 'student');
  perform public.log_activity(v_id, 'member.joined', 'user', v_uid::text, '{"role": "student"}');
  return v_id;
end;
$$;

-- Removes it for good. Returns the files that belonged to it, for the server to delete.
create or replace function public.end_practice(p_project_id uuid)
returns text[] language plpgsql security definer set search_path = ''
as $$
begin
  if not public.only_mine(p_project_id) or not exists (select 1 from public.projects where id = p_project_id and practice) then
    raise exception 'practice project not found' using errcode = 'insufficient_privilege';
  end if;
  update public.projects set deleted_at = coalesce(deleted_at, now()), deleted_by = coalesce(deleted_by, auth.uid()) where id = p_project_id;
  return public.remove_project(p_project_id);
end;
$$;

revoke execute on function public.sample_professor(), public.start_practice(), public.end_practice(uuid) from public, anon, authenticated;
grant execute on function public.start_practice(), public.end_practice(uuid) to authenticated;
