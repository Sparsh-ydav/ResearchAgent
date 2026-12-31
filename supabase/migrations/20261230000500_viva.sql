-- Feature 6: the viva package. Everything in it comes from this one function: stored data only, read
-- in a single statement so that the parts agree with each other.
--
-- Generating a package is itself logged, before the data is read, so the package's timeline and
-- latest hash include it.

create or replace function public.generate_viva_package(p_project_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_data jsonb;
begin
  if not public.is_project_member(p_project_id) then
    raise exception 'project not found' using errcode = 'insufficient_privilege';
  end if;
  if not public.has_project_role(p_project_id, 'professor') then
    raise exception 'only a professor can generate the viva package' using errcode = 'insufficient_privilege';
  end if;

  perform public.log_activity(p_project_id, 'viva.generated', 'project', p_project_id::text);

  select jsonb_build_object(
    'generated_at', now(),
    'generated_by', auth.uid(),
    'project', (select to_jsonb(p) from public.projects p where p.id = p_project_id),
    -- Anyone who appears in the record, by id.
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'name', u.display_name, 'email', u.email,
                                                            'role', m.role, 'joined_at', m.joined_at) order by m.joined_at), '[]')
               from public.project_members m join public.users u on u.id = m.user_id where m.project_id = p_project_id),
    'timeline', (select coalesce(jsonb_agg(to_jsonb(a) - 'project_id' order by a.id), '[]')
                 from public.activity_log a where a.project_id = p_project_id),
    'chain', jsonb_build_object(
      'problems', (select coalesce(jsonb_agg(to_jsonb(v)), '[]') from public.verify_activity_chain(p_project_id) v),
      'entries', (select count(*) from public.activity_log a where a.project_id = p_project_id),
      'latest_hash', (select a.hash from public.activity_log a where a.project_id = p_project_id order by a.id desc limit 1)),
    'sources', (select coalesce(jsonb_agg(to_jsonb(s) - 'project_id' order by s.created_at, s.id), '[]')
                from public.sources s where s.project_id = p_project_id),
    'sections', (select coalesce(jsonb_agg(to_jsonb(s) - 'project_id' order by s.position), '[]')
                 from public.sections s where s.project_id = p_project_id),
    'versions', (select coalesce(jsonb_agg(to_jsonb(v) - 'project_id' - 'content' order by v.section_id, v.number), '[]')
                 from public.section_versions v where v.project_id = p_project_id),
    -- Every request, with the model's answer and the professor's decision where there is one.
    'ai', (select coalesce(jsonb_agg(jsonb_build_object(
              'id', r.id, 'section_id', r.section_id, 'kind', r.kind, 'original', r.original,
              'requested_by', r.requested_by, 'requested_at', r.created_at,
              'suggested', g.suggested, 'model', g.model, 'prompt_version', g.prompt_version, 'answered_at', g.created_at,
              'decision', d.decision, 'note', d.note, 'decided_by', d.decided_by, 'decided_at', d.decided_at)
              order by r.created_at, r.id), '[]')
           from public.ai_requests r
           left join public.ai_suggestions g on g.id = r.id
           left join public.ai_suggestion_decisions d on d.suggestion_id = r.id
           where r.project_id = p_project_id),
    'comments', (select coalesce(jsonb_agg((to_jsonb(t) - 'project_id') || jsonb_build_object('comments',
                   (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'author_id', c.author_id, 'body', c.body, 'created_at', c.created_at)
                                              order by c.created_at, c.id), '[]')
                    from public.comments c where c.thread_id = t.id)) order by t.created_at, t.id), '[]')
                 from public.comment_threads t where t.project_id = p_project_id)
  ) into v_data;
  return v_data;
end;
$$;

revoke execute on function public.generate_viva_package(uuid) from public, anon, authenticated;
grant execute on function public.generate_viva_package(uuid) to authenticated;
