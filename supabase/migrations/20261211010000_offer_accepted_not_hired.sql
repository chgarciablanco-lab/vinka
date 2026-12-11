-- Auditoría 10-12 (hallazgo 1): aceptar una carta oferta ya NO marca a la persona como contratada.
-- La carta queda «aceptada» y el proceso sigue en «Oferta» hasta que alguien autorizado de la empresa confirme el ingreso
-- (cambio de etapa a «Contratado/a», que ya queda en el historial). Aplica a postulantes con cuenta y sin cuenta.
-- No reclasifica contrataciones históricas. Respaldo de cada función antes de cambiarla.

create schema if not exists backup;
create table if not exists backup.fn_respond_offer_20261211 as select now() saved_at, pg_get_functiondef('public.respond_offer(uuid,boolean,text)'::regprocedure) def;
revoke all on backup.fn_respond_offer_20261211 from public, anon, authenticated;
create table if not exists backup.fn_public_ext_offer_respond_20261211 as select now() saved_at, pg_get_functiondef('public.public_ext_offer_respond(uuid,boolean,text)'::regprocedure) def;
revoke all on backup.fn_public_ext_offer_respond_20261211 from public, anon, authenticated;
create table if not exists backup.fn_company_report_20261211 as select now() saved_at, pg_get_functiondef('public.company_report(uuid,integer)'::regprocedure) def;
revoke all on backup.fn_company_report_20261211 from public, anon, authenticated;
create table if not exists backup.fn_job_pipeline_20261211 as select now() saved_at, pg_get_functiondef('public.job_pipeline(uuid)'::regprocedure) def;
revoke all on backup.fn_job_pipeline_20261211 from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.respond_offer(p_id uuid, p_accept boolean, p_note text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o offers; who text; members uuid[];
begin
  select * into o from offers where id = p_id;
  if o.id is null or o.candidate_id <> auth.uid() then raise exception 'Oferta no encontrada'; end if;
  if o.status <> 'enviada' then raise exception 'Esta oferta ya no está vigente'; end if;
  if o.expires_on is not null and o.expires_on < (now() at time zone 'America/Santiago')::date then raise exception 'La oferta venció. Escríbele a la empresa por el chat.'; end if;
  update offers set status = case when p_accept then 'aceptada' else 'rechazada' end, responded_at = now(), response_note = left(coalesce(p_note,''), 1000) where id = p_id;
  perform log_event(o.company_id, o.job_id, o.candidate_id, null, case when p_accept then 'offer_accepted' else 'offer_rejected' end, '{}'::jsonb);
  -- Aceptar la carta NO es contratar: el proceso queda en «Oferta» (oferta aceptada) hasta que la empresa confirme el ingreso
  if p_accept then
    update matches set stage = 'oferta' where id = o.match_id and stage in ('match', 'contacto', 'entrevista');
  end if;
  select trim(first_name || ' ' || last_name) into who from profiles where id = o.candidate_id;
  select array_agg(user_id) into members from company_members where company_id = o.company_id and role <> 'viewer';
  perform notify_users(members, 'offer_response',
    case when p_accept then who || ' aceptó la oferta' else who || ' rechazó la oferta' end,
    case when p_accept then 'Para «' || o.position || '». Cuando se concrete el ingreso, confirma la contratación en su ficha.'
         else 'Para «' || o.position || '».' || case when coalesce(p_note,'') <> '' then ' Comentario: ' || left(p_note, 120) else '' end end,
    '/vacantes/' || o.job_id || '/candidato/' || o.candidate_id, true);
end $function$;

CREATE OR REPLACE FUNCTION public.public_ext_offer_respond(p_token uuid, p_accept boolean, p_note text DEFAULT ''::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o external_offers; e external_applicants; note text := left(trim(coalesce(p_note, '')), 1000);
begin
  select * into o from external_offers where token = p_token for update;
  if o.id is null or o.status = 'por_aprobar' then raise exception 'Este enlace no es válido.'; end if;
  if o.status = 'retirada' then raise exception 'La empresa retiró esta oferta.'; end if;
  if o.status = 'enviada' and o.expires_on is not null and o.expires_on < (now() at time zone 'America/Santiago')::date then
    raise exception 'La oferta venció. Contáctate con la empresa.'; end if;
  if o.status <> 'enviada' then raise exception 'Esta oferta ya fue respondida.'; end if;
  select * into e from external_applicants where id = o.external_id;
  update external_offers set status = case when p_accept then 'aceptada' else 'rechazada' end, responded_at = now(), response_note = note where id = o.id;
  -- Aceptar la carta NO es contratar: queda en «Oferta» (oferta aceptada) hasta que la empresa confirme el ingreso
  if p_accept then
    update external_applicants set stage = 'oferta', stage_changed_at = now() where id = e.id and stage in ('nuevo', 'contactado', 'entrevista');
  end if;
  perform log_event(o.company_id, o.job_id, null, e.id, case when p_accept then 'offer_accepted' else 'offer_declined' end, jsonb_build_object('external_offer', o.id));
  perform notify_users(array(select unnest(company_staff(o.company_id, array['owner', 'admin', 'recruiter', 'client']))), 'offer_response',
    e.full_name || case when p_accept then ' aceptó la oferta' else ' no aceptó la oferta' end,
    case when note <> '' then note else o.position end || case when p_accept then '. Cuando se concrete el ingreso, confirma la contratación en su ficha.' else '' end, '/vacantes/' || o.job_id || '/externo/' || e.id, true);
  return case when p_accept then 'aceptada' else 'rechazada' end;
end $function$;

CREATE OR REPLACE FUNCTION public.company_report(p_company uuid, p_days integer DEFAULT 90)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare since timestamptz := case when p_days is null or p_days <= 0 then '-infinity'::timestamptz else now() - make_interval(days => p_days) end;
        res jsonb;
begin
  if not is_company_member(p_company) then raise exception 'Sin acceso'; end if;
  with mx as (
    select m.*, greatest(case when m.stage = 'descartado' then -1 else stage_rank(m.stage) end,
      coalesce((select max(stage_rank(e.detail->>'to')) from pipeline_events e where e.job_id = m.job_id and e.candidate_id = m.candidate_id and e.kind = 'stage'), 0)) mr
    from matches m where m.company_id = p_company and m.created_at >= since
  ), ex as (
    select e.*, greatest(case when e.stage = 'descartado' then -1 else stage_rank(e.stage) end,
      coalesce((select max(stage_rank(pe.detail->>'to')) from pipeline_events pe where pe.external_id = e.id and pe.kind = 'stage'), 0)) mr
    from external_applicants e where e.company_id = p_company and e.created_at >= since
  ), per_job as (
    select j.id, j.title, j.status, j.created_at,
      (select count(*) from job_views v where v.job_id = j.id and v.created_at >= since) views,
      (select count(*) from candidate_job_actions a where a.job_id = j.id and a.action = 'interest' and a.created_at >= since) applied,
      (select count(*) from mx where mx.job_id = j.id) matches,
      (select count(*) from mx where mx.job_id = j.id and mx.mr >= 1) + (select count(*) from ex where ex.job_id = j.id and ex.mr >= 1) contacted,
      (select count(*) from mx where mx.job_id = j.id and mx.mr >= 2) + (select count(*) from ex where ex.job_id = j.id and ex.mr >= 2) interviewed,
      (select count(*) from mx where mx.job_id = j.id and mx.mr >= 3) + (select count(*) from ex where ex.job_id = j.id and ex.mr >= 3) offered,
      (select count(*) from mx where mx.job_id = j.id and mx.stage = 'contratado') + (select count(*) from ex where ex.job_id = j.id and ex.stage = 'contratado') hired,
      (select count(*) from mx where mx.job_id = j.id and mx.stage = 'descartado') + (select count(*) from ex where ex.job_id = j.id and ex.stage = 'descartado') rejected,
      (select count(*) from ex where ex.job_id = j.id) externals,
      (select round(avg(extract(epoch from (mx.hired_at - mx.created_at)) / 86400)::numeric, 1) from mx where mx.job_id = j.id and mx.hired_at is not null) days_to_hire,
      (select count(*) from offers o where o.job_id = j.id and o.created_at >= since)
        + (select count(*) from external_offers x where x.job_id = j.id and x.status <> 'por_aprobar' and x.created_at >= since) offers_sent,
      (select count(*) from offers o where o.job_id = j.id and o.status = 'aceptada' and o.created_at >= since)
        + (select count(*) from external_offers x where x.job_id = j.id and x.status = 'aceptada' and x.created_at >= since) offers_accepted
    from jobs j where j.company_id = p_company and j.status <> 'draft'
  ), src as (
    select 'VINKA' source, count(*) total, count(*) filter (where stage = 'contratado') hired from mx
    union all
    select coalesce(nullif(source, ''), 'Otro portal'), count(*), count(*) filter (where stage = 'contratado') from ex group by 1
  )
  select jsonb_build_object(
    'days', p_days,
    'jobs', coalesce((select jsonb_agg(to_jsonb(pj) order by pj.created_at desc) from per_job pj), '[]'::jsonb),
    'sources', coalesce((select jsonb_agg(to_jsonb(s) order by s.total desc) from src s where s.total > 0), '[]'::jsonb),
    'days_to_hire', (select round(avg(extract(epoch from (hired_at - created_at)) / 86400)::numeric, 1) from mx where hired_at is not null),
    'days_to_first_step', (select round(avg(extract(epoch from (e.created_at - mx.created_at)) / 86400)::numeric, 1) from mx
        join lateral (select created_at from pipeline_events pe where pe.job_id = mx.job_id and pe.candidate_id = mx.candidate_id and pe.kind = 'stage' order by created_at limit 1) e on true)
  ) into res;
  return res;
end $function$;

CREATE OR REPLACE FUNCTION public.job_pipeline(p_job uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare j jobs; res jsonb;
begin
  select * into j from jobs where id = p_job;
  if j.id is null or not (is_company_member(j.company_id) or is_job_collaborator(j.id)) then raise exception 'Vacante no encontrada'; end if;
  with ev as (
    select job_id, candidate_id, external_id, round(avg(overall)::numeric, 1) avg, count(*) n,
           count(*) filter (where recommendation = 'si') yes from evaluations where job_id = p_job group by 1,2,3
  ), cards as (
    -- Postularon (dijeron "Me interesa") y la empresa aún no decide
    select 'interesado' kind, a.candidate_id id, a.candidate_id, 'postulante' stage, a.created_at since,
      trim(p.first_name || ' ' || left(p.last_name,1) || case when p.last_name <> '' then '.' else '' end) name,
      cp.headline, cp.comuna, knocked_out(j.questions, a.answers) ko, a.answers is not null answered, null::uuid match_id, 'vinka' source,
      exists (select 1 from company_candidate_actions x where x.job_id = p_job and x.candidate_id = a.candidate_id and x.action = 'save') saved
    from candidate_job_actions a join profiles p on p.id = a.candidate_id join candidate_profiles cp on cp.user_id = a.candidate_id
    where a.job_id = p_job and a.action = 'interest'
      -- «Guardar» no es una decisión: la persona sigue en el tablero (antes desaparecía). Solo se ocultan las descartadas.
      and not exists (select 1 from company_candidate_actions x where x.job_id = p_job and x.candidate_id = a.candidate_id and x.action in ('pass', 'interest'))
      and not exists (select 1 from matches m where m.job_id = p_job and m.candidate_id = a.candidate_id)
    union all
    select 'match', m.candidate_id, m.candidate_id, m.stage, m.stage_changed_at,
      trim(p.first_name || ' ' || p.last_name), cp.headline, cp.comuna,
      knocked_out(j.questions, a.answers), a.answers is not null, m.id, 'vinka', false
    from matches m join profiles p on p.id = m.candidate_id join candidate_profiles cp on cp.user_id = m.candidate_id
    left join candidate_job_actions a on a.job_id = m.job_id and a.candidate_id = m.candidate_id
    where m.job_id = p_job and not m.closed
    union all
    select 'externo', e.id, null, ext_to_col(e.stage), e.stage_changed_at, e.full_name, e.headline, '', false, false, null, coalesce(nullif(e.source,''), 'externo'), false
    from external_applicants e where e.job_id = p_job
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'kind', c.kind, 'id', c.id, 'candidate_id', c.candidate_id, 'match_id', c.match_id, 'stage', c.stage, 'since', c.since,
      'name', c.name, 'headline', c.headline, 'comuna', c.comuna, 'knocked_out', c.ko, 'answered', c.answered, 'source', c.source, 'saved', c.saved,
      'eval_avg', ev.avg, 'eval_n', coalesce(ev.n, 0), 'eval_yes', coalesce(ev.yes, 0),
      'fit', (select (data->>'score')::int from ai_insights ai where ai.job_id = p_job and ai.candidate_id = c.candidate_id and ai.kind = 'fit'),
      'tags', coalesce((select jsonb_agg(t.tag order by t.tag) from candidate_tags t where t.company_id = j.company_id and t.subject_id = c.id), '[]'::jsonb),
      'next_interview', (select min(i.starts_at) from interviews i where i.match_id = c.match_id and i.status = 'confirmada' and i.starts_at > now()),
      -- Oferta aceptada pendiente de confirmar el ingreso (aún no es una contratación)
      'offer_accepted', c.stage = 'oferta' and (
        (c.match_id is not null and (select o.status from offers o where o.match_id = c.match_id and o.status <> 'retirada' order by o.created_at desc limit 1) = 'aceptada')
        or (c.kind = 'externo' and (select x.status from external_offers x where x.external_id = c.id and x.status <> 'retirada' order by x.created_at desc limit 1) = 'aceptada'))
    ) order by c.since desc), '[]'::jsonb) into res
  from cards c left join ev on (c.candidate_id is not null and ev.candidate_id = c.candidate_id) or (c.kind = 'externo' and ev.external_id = c.id);
  return jsonb_build_object('job', jsonb_build_object('id', j.id, 'title', j.title, 'status', j.status, 'questions', j.questions, 'company_id', j.company_id),
    'can_manage', can_manage(j.company_id), 'cards', res,
    -- Desglose para explicar la diferencia entre «postulaciones» (acceso) y «personas en el tablero»
    'counts', jsonb_build_object(
      'con_cuenta', (select count(*) from candidate_job_actions a where a.job_id = j.id and a.action = 'interest'),
      'externas', (select count(*) from external_applicants e where e.job_id = j.id),
      'descartadas_antes', (select count(*) from candidate_job_actions a where a.job_id = j.id and a.action = 'interest'
          and exists (select 1 from company_candidate_actions x where x.job_id = j.id and x.candidate_id = a.candidate_id and x.action = 'pass')
          and not exists (select 1 from matches m where m.job_id = j.id and m.candidate_id = a.candidate_id)),
      'guardadas', (select count(*) from candidate_job_actions a where a.job_id = j.id and a.action = 'interest'
          and exists (select 1 from company_candidate_actions x where x.job_id = j.id and x.candidate_id = a.candidate_id and x.action = 'save')
          and not exists (select 1 from matches m where m.job_id = j.id and m.candidate_id = a.candidate_id)),
      'cerradas', (select count(*) from matches m where m.job_id = j.id and m.closed),
      'invitadas', (select count(*) from matches m where m.job_id = j.id and not m.closed
          and not exists (select 1 from candidate_job_actions a where a.job_id = j.id and a.candidate_id = m.candidate_id and a.action = 'interest'))));
end $function$;
