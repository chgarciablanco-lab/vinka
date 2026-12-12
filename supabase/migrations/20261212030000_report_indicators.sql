-- Auditoría 11-12 (hallazgo 09): indicadores con hecho, población y fecha definidos.
--  · Enviadas: cartas con evidencia de envío (evento «offer_sent»), por la fecha del envío. No cuentan las que esperan
--    aprobación ni las retiradas sin enviarse; una carta retirada después de enviada sí se envió.
--  · Aceptadas: por la fecha de la respuesta.  · Contratados: confirmados en el período, por la fecha de confirmación,
--    aunque el proceso haya empezado antes del período.  · Días a contratar: desde el match hasta la confirmación.
--  · Interesados, match, etapas alcanzadas y «En proceso» siguen contando por la fecha de inicio (como dice el glosario).
create schema if not exists backup;
create table if not exists backup.fn_company_report_20261212 as select now() saved_at, pg_get_functiondef('public.company_report(uuid,integer)'::regprocedure) def;
revoke all on backup.fn_company_report_20261212 from public, anon, authenticated;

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
  ), hm as (
    -- Contrataciones CONFIRMADAS en el período, por la fecha de confirmación (aunque el proceso haya empezado antes)
    select m.job_id, m.created_at, coalesce((select max(e.created_at) from pipeline_events e where e.job_id = m.job_id and e.candidate_id = m.candidate_id and e.kind = 'stage' and e.detail->>'to' = 'contratado'), m.hired_at, m.stage_changed_at, m.created_at) hired_on
    from matches m where m.company_id = p_company and m.stage = 'contratado'
  ), he as (
    select e.job_id, coalesce(nullif(e.source, ''), 'Otro portal') source, coalesce((select max(pe.created_at) from pipeline_events pe where pe.external_id = e.id and pe.kind = 'stage' and pe.detail->>'to' = 'contratado'), e.stage_changed_at, e.created_at) hired_on
    from external_applicants e where e.company_id = p_company and e.stage = 'contratado'
  ), per_job as (
    select j.id, j.title, j.status, j.created_at,
      (select count(*) from job_views v where v.job_id = j.id and v.created_at >= since) views,
      (select count(*) from candidate_job_actions a where a.job_id = j.id and a.action = 'interest' and a.created_at >= since) applied,
      (select count(*) from mx where mx.job_id = j.id) matches,
      (select count(*) from mx where mx.job_id = j.id and mx.mr >= 1) + (select count(*) from ex where ex.job_id = j.id and ex.mr >= 1) contacted,
      (select count(*) from mx where mx.job_id = j.id and mx.mr >= 2) + (select count(*) from ex where ex.job_id = j.id and ex.mr >= 2) interviewed,
      (select count(*) from mx where mx.job_id = j.id and mx.mr >= 3) + (select count(*) from ex where ex.job_id = j.id and ex.mr >= 3) offered,
      (select count(*) from hm where hm.job_id = j.id and hm.hired_on >= since) + (select count(*) from he where he.job_id = j.id and he.hired_on >= since) hired,
      (select count(*) from mx where mx.job_id = j.id and mx.stage = 'descartado') + (select count(*) from ex where ex.job_id = j.id and ex.stage = 'descartado') rejected,
      (select count(*) from ex where ex.job_id = j.id) externals,
      (select round(avg(extract(epoch from (hm.hired_on - hm.created_at)) / 86400)::numeric, 1) from hm where hm.job_id = j.id and hm.hired_on >= since) days_to_hire,
      -- Cartas ENVIADAS: por la evidencia del envío (evento «offer_sent»), en la fecha del envío. No cuentan las que esperan
      -- aprobación ni las retiradas antes de enviarse; una retirada después de enviada sí cuenta como enviada.
      (select count(distinct coalesce(pe.detail->>'offer', pe.detail->>'external_offer')) from pipeline_events pe where pe.job_id = j.id and pe.kind = 'offer_sent' and pe.created_at >= since) offers_sent,
      -- Cartas ACEPTADAS en el período, por la fecha de la respuesta
      (select count(*) from offers o where o.job_id = j.id and o.status = 'aceptada' and o.responded_at >= since)
        + (select count(*) from external_offers x where x.job_id = j.id and x.status = 'aceptada' and x.responded_at >= since) offers_accepted
    from jobs j where j.company_id = p_company and j.status <> 'draft'
  ), src as (
    select 'VINKA' source, (select count(*) from mx) total, (select count(*) from hm where hm.hired_on >= since) hired
    union all
    select s, sum(t), sum(h) from (
      select coalesce(nullif(source, ''), 'Otro portal') s, count(*) t, 0 h from ex group by 1
      union all select source, 0, count(*) from he where he.hired_on >= since group by 1) z group by s
  )
  select jsonb_build_object(
    'days', p_days,
    'jobs', coalesce((select jsonb_agg(to_jsonb(pj) order by pj.created_at desc) from per_job pj), '[]'::jsonb),
    'sources', coalesce((select jsonb_agg(to_jsonb(s) order by s.total desc) from src s where s.total > 0), '[]'::jsonb),
    'days_to_hire', (select round(avg(extract(epoch from (hired_on - created_at)) / 86400)::numeric, 1) from hm where hired_on >= since),
    'days_to_first_step', (select round(avg(extract(epoch from (e.created_at - mx.created_at)) / 86400)::numeric, 1) from mx
        join lateral (select created_at from pipeline_events pe where pe.job_id = mx.job_id and pe.candidate_id = mx.candidate_id and pe.kind = 'stage' order by created_at limit 1) e on true)
  ) into res;
  return res;
end $function$;
