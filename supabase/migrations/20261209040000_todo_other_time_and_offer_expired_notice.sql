-- Dos pendientes cerrados:
-- 1) Panel: «postulante(s) pidió otro horario de entrevista» para las entrevistas sin cuenta, con acceso a la ficha.
-- 2) Cuando una oferta vence, también se avisa a la persona (antes solo a la empresa).
-- Respaldo de las dos funciones que cambian. No modifica datos.
create schema if not exists backup;
create table if not exists backup.fn_company_todo_20261209 as select now() saved_at, pg_get_functiondef('public.company_todo(uuid)'::regprocedure) def;
create table if not exists backup.fn_expire_offers_20261209 as select now() saved_at, pg_get_functiondef('public.expire_offers()'::regprocedure) def;
revoke all on backup.fn_company_todo_20261209, backup.fn_expire_offers_20261209 from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.company_todo(p_company uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare out jsonb := '[]'::jsonb; n int; top uuid; v_path text; manage boolean; adm boolean; cl_today date := (now() at time zone 'America/Santiago')::date;
begin
  if not is_company_member(p_company) then raise exception 'No tienes acceso a esta empresa'; end if;
  manage := can_manage(p_company);
  adm := is_company_admin(p_company) or member_role(p_company) = 'client';

  -- Personas que dijeron «Me interesa» y la empresa aún no decide (misma regla que la columna «Postulantes» del proceso)
  if manage then
    select count(*), (array_agg(j.id order by cnt desc))[1] into n, top from (
      select j.id, count(*) cnt from jobs j join candidate_job_actions a on a.job_id = j.id and a.action = 'interest'
      where j.company_id = p_company and j.status = 'published' and a.created_at >= now() - interval '30 days'
        and not exists (select 1 from company_candidate_actions x where x.job_id = j.id and x.candidate_id = a.candidate_id)
        and not exists (select 1 from matches m where m.job_id = j.id and m.candidate_id = a.candidate_id)
      group by j.id) j;
    select coalesce(sum(cnt), 0) into n from (
      select count(*) cnt from jobs j join candidate_job_actions a on a.job_id = j.id and a.action = 'interest'
      where j.company_id = p_company and j.status = 'published' and a.created_at >= now() - interval '30 days'
        and not exists (select 1 from company_candidate_actions x where x.job_id = j.id and x.candidate_id = a.candidate_id)
        and not exists (select 1 from matches m where m.job_id = j.id and m.candidate_id = a.candidate_id)) s;
    if n > 0 then out := out || jsonb_build_object('key', 'interesados', 'n', n, 'label', case when n = 1 then 'persona interesada sin revisar (últimos 30 días)' else 'personas interesadas sin revisar (últimos 30 días)' end, 'url', '/vacantes/' || top || '/proceso'); end if;
  end if;

  -- Procesos detenidos: misma regla que el aviso «sin avanzar», en vacantes publicadas o en pausa (los procesos en pausa siguen)
  if manage then
    select count(*) into n from matches m join jobs j on j.id = m.job_id join companies c on c.id = p_company
    where m.company_id = p_company and not m.closed and j.status in ('published', 'paused') and coalesce(c.stale_days, 0) > 0
      and m.stage in ('match', 'contacto', 'entrevista', 'oferta')
      and coalesce(m.stage_changed_at, m.created_at) < now() - make_interval(days => c.stale_days);
    if n > 0 then out := out || jsonb_build_object('key', 'estancados', 'n', n, 'label', case when n = 1 then 'proceso sin avanzar hace más de ' else 'procesos sin avanzar hace más de ' end
      || (select stale_days from companies where id = p_company) || ' días', 'url', '/pendientes/sin-avanzar'); end if;
  end if;

  -- Postulaciones guardadas para decidir después: siguen siendo un pendiente hasta que alguien decida
  if manage then
    select count(*) into n from candidate_job_actions a join jobs j on j.id = a.job_id
    where j.company_id = p_company and j.status in ('published', 'paused') and a.action = 'interest'
      and exists (select 1 from company_candidate_actions x where x.job_id = a.job_id and x.candidate_id = a.candidate_id and x.action = 'save')
      and not exists (select 1 from matches m where m.job_id = a.job_id and m.candidate_id = a.candidate_id);
    if n > 0 then out := out || jsonb_build_object('key', 'guardadas', 'n', n, 'label', case when n = 1 then 'postulación guardada por decidir' else 'postulaciones guardadas por decidir' end, 'url', '/pendientes/guardadas'); end if;
  end if;

  -- Postulantes sin cuenta que pidieron otro horario para su entrevista: hay que proponerles uno nuevo
  if manage then
    select count(*), (array_agg('/vacantes/' || i.job_id || '/externo/' || i.external_id order by i.responded_at))[1] into n, v_path
    from external_interviews i where i.company_id = p_company and i.status = 'pide_otro';
    if n > 0 then out := out || jsonb_build_object('key', 'otro_horario', 'n', n, 'label', case when n = 1 then 'postulante pidió otro horario de entrevista' else 'postulantes pidieron otro horario de entrevista' end, 'url', v_path); end if;
  end if;

  -- Conversaciones de esta empresa con mensajes de la persona que tú no has leído
  select count(distinct m.id) into n from matches m
  left join chat_reads cr on cr.match_id = m.id and cr.user_id = auth.uid()
  where m.company_id = p_company and not m.closed
    and exists (select 1 from messages g where g.match_id = m.id and g.sender_id = m.candidate_id
                and g.created_at > greatest(coalesce(cr.read_at, '-infinity'::timestamptz), chat_unread_since()));
  if n > 0 then out := out || jsonb_build_object('key', 'chats', 'n', n, 'label', case when n = 1 then 'chat con mensajes sin leer' else 'chats con mensajes sin leer' end, 'url', '/chats'); end if;

  -- Entrevistas confirmadas de hoy y mañana (hora de Chile)
  select count(*) into n from interviews
  where company_id = p_company and status = 'confirmada' and ends_at > now()
    and starts_at < ((cl_today + 2)::timestamp at time zone 'America/Santiago');
  if n > 0 then out := out || jsonb_build_object('key', 'entrevistas', 'n', n, 'label', case when n = 1 then 'entrevista hoy o mañana' else 'entrevistas hoy y mañana' end, 'url', '/agenda'); end if;

  -- Cartas oferta esperando aprobación interna (solo quien puede aprobarlas)
  if adm then
    select count(*), (array_agg(id order by created_at))[1] into n, top from offers where company_id = p_company and status = 'por_aprobar';
    if n > 0 then out := out || jsonb_build_object('key', 'ofertas_aprobar', 'n', n, 'label', case when n = 1 then 'carta oferta por aprobar' else 'cartas oferta por aprobar' end, 'url', '/ofertas/' || top); end if;
  end if;

  -- Cartas oferta enviadas que vencen en 2 días o menos sin respuesta
  if manage then
    select count(*), (array_agg(id order by expires_on))[1] into n, top from offers
    where company_id = p_company and status = 'enviada' and expires_on is not null and expires_on between cl_today and cl_today + 2;
    if n > 0 then out := out || jsonb_build_object('key', 'ofertas_vencen', 'n', n, 'label', case when n = 1 then 'carta oferta vence sin respuesta' else 'cartas oferta vencen sin respuesta' end, 'url', '/ofertas/' || top); end if;
  end if;

  -- Vacantes esperando aprobación interna (solo administradores)
  if is_company_admin(p_company) then
    select count(*) into n from jobs where company_id = p_company and status = 'review';
    if n > 0 then out := out || jsonb_build_object('key', 'vacantes_aprobar', 'n', n, 'label', case when n = 1 then 'vacante esperando tu aprobación' else 'vacantes esperando tu aprobación' end, 'url', '#vacantes'); end if;
  end if;

  return out;
end $function$;

CREATE OR REPLACE FUNCTION public.expire_offers()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r record;
begin
  for r in update offers set status = 'vencida'
    where status = 'enviada' and expires_on is not null and expires_on < (now() at time zone 'America/Santiago')::date returning * loop
    perform log_event(r.company_id, r.job_id, r.candidate_id, null, 'offer_expired', jsonb_build_object('offer', r.id));
    perform notify_users(array(select unnest(company_staff(r.company_id, array['owner', 'admin', 'recruiter', 'client']))), 'offer_expired',
      'Oferta vencida: ' || short_name(r.candidate_id), 'La oferta para «' || r.position || '» venció sin respuesta. Puedes editarla y reenviarla.',
      '/ofertas/' || r.id, false);
    -- La persona también se entera (antes solo lo sabía la empresa)
    perform notify_users(array[r.candidate_id], 'offer_expired_candidate',
      'Venció tu oferta de ' || coalesce((select display_name from companies where id = r.company_id), 'la empresa'),
      'La oferta para «' || r.position || '» venció sin respuesta. Si sigues interesado/a, escríbele a la empresa por el chat.',
      '/ofertas/' || r.id, true);
  end loop;
end $function$;
