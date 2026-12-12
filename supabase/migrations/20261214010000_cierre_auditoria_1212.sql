-- Cierre técnico de la auditoría del 12-12-2026.
-- 1) Conservación: cada documento se cuenta desde su propia fecha; las evaluaciones cerradas, desde su cierre (una evaluación
--    creada hace más de 24 meses pero cerrada hace poco ya no se borra antes de tiempo); las vacantes cerradas, desde su cierre.
-- 2) Respuestas a solicitudes de privacidad: entrega verificable (correo y enlace personal para quien no tiene cuenta, aviso en
--    la app para quien tiene), con estado de comunicación, canal y fecha; no se da por comunicada solo porque se registró.
-- 3) Solicitudes idempotentes: reintentar no duplica.
-- Respaldo de cada función que cambia.
create schema if not exists backup;
create table if not exists backup.fn_cierre_1212_20261214 as
  select now() saved_at, p.oid::regprocedure::text fn, pg_get_functiondef(p.oid) def
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname in ('eval_purge', 'purge_old_data', 'privacy_request_create', 'public_privacy_request', 'my_privacy_requests',
    'admin_privacy_requests', 'admin_privacy_request_update', 'public_ext_status', 'export_my_data');
revoke all on backup.fn_cierre_1212_20261214 from public, anon, authenticated;

-- ═════════════ 1. Conservación ═════════════
-- Fecha de cierre de cada vacante (antes se usaba updated_at, que cambia con cualquier edición)
alter table public.jobs add column if not exists closed_at timestamptz;
-- Relleno de las vacantes ya cerradas con su última edición. Se apagan solo durante este update los guardias que reescriben
-- updated_at, para no cambiar la fecha de edición de las vacantes reales (no se tocan status ni contenido: no hay avisos)
alter table public.jobs disable trigger job_guard;
alter table public.jobs disable trigger job_owner_guard;
update public.jobs set closed_at = updated_at where status = 'closed' and closed_at is null;
alter table public.jobs enable trigger job_guard;
alter table public.jobs enable trigger job_owner_guard;
create or replace function public.job_closed_at() returns trigger language plpgsql set search_path = public as $$
begin
  if new.status = 'closed' and (tg_op = 'INSERT' or old.status is distinct from 'closed') then new.closed_at := now();
  elsif new.status <> 'closed' then new.closed_at := null; end if;
  return new;
end $$;
drop trigger if exists trg_job_closed_at on public.jobs;
create trigger trg_job_closed_at before insert or update of status on public.jobs for each row execute function public.job_closed_at();

create or replace function public.purge_old_data()
 returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare cutoff timestamptz := now() - interval '12 months'; idle timestamptz := now() - interval '24 months'; n1 int; n2 int; n3 int; n4 int; n5 int;
begin
  -- Postulantes sin cuenta: 12 meses desde su última etapa
  delete from external_applicants where linked_user_id is null and stage_changed_at < cutoff and created_at < cutoff;
  get diagnostics n1 = row_count;
  -- Notas y evaluaciones: 12 meses desde el cierre del proceso (descartado/contratado) o de la vacante; 24 meses sin movimiento si nunca se cerró
  with old as (select job_id, candidate_id from matches where stage in ('descartado','contratado') and coalesce(stage_changed_at, created_at) < cutoff
               union select job_id, candidate_id from matches where coalesce(stage_changed_at, created_at) < idle
               union select a.job_id, a.candidate_id from candidate_job_actions a join jobs j on j.id = a.job_id where j.status = 'closed' and coalesce(j.closed_at, j.updated_at) < cutoff
               union select a.job_id, a.candidate_id from candidate_job_actions a where a.created_at < idle
                 and not exists (select 1 from matches m where m.job_id = a.job_id and m.candidate_id = a.candidate_id and coalesce(m.stage_changed_at, m.created_at) >= idle))
  delete from candidate_notes n using old where n.job_id = old.job_id and n.candidate_id = old.candidate_id;
  get diagnostics n2 = row_count;
  with old as (select job_id, candidate_id from matches where stage in ('descartado','contratado') and coalesce(stage_changed_at, created_at) < cutoff
               union select job_id, candidate_id from matches where coalesce(stage_changed_at, created_at) < idle
               union select a.job_id, a.candidate_id from candidate_job_actions a join jobs j on j.id = a.job_id where j.status = 'closed' and coalesce(j.closed_at, j.updated_at) < cutoff
               union select a.job_id, a.candidate_id from candidate_job_actions a where a.created_at < idle
                 and not exists (select 1 from matches m where m.job_id = a.job_id and m.candidate_id = a.candidate_id and coalesce(m.stage_changed_at, m.created_at) >= idle))
  delete from evaluations v using old where v.job_id = old.job_id and v.candidate_id = old.candidate_id;
  get diagnostics n3 = row_count;
  -- Cada registro desde su propia fecha
  delete from ai_insights where created_at < cutoff;
  delete from job_views where created_at < idle;
  delete from ai_usage where day < (now() - interval '90 days')::date;
  delete from notifications where created_at < cutoff and read_at is not null;
  delete from email_outbox where created_at < cutoff;
  get diagnostics n4 = row_count;
  delete from ai_log where created_at < idle;
  -- Etiquetas de candidatos: no tenían plazo (la política decía 12 meses y no se borraban). 24 meses desde que se pusieron.
  delete from candidate_tags where created_at < idle;
  delete from pipeline_events where created_at < now() - interval '36 months';
  delete from audit_logs where created_at < now() - interval '36 months';
  delete from privacy_requests where status in ('resuelta', 'rechazada') and resolved_at < now() - interval '36 months';
  get diagnostics n5 = row_count;
  return jsonb_build_object('externos', n1, 'notas', n2, 'evaluaciones', n3, 'correos', n4, 'solicitudes', n5);
end $function$;

create or replace function public.eval_purge()
 returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare a int; b int; c int;
begin
  -- Documentos: 12 meses desde que se cargó cada uno (antes: desde la creación de la evaluación). El archivo queda sin dueño
  -- y la limpieza diaria de almacenamiento (cleanup-files) lo borra al día siguiente.
  delete from assessment_files where created_at < now() - interval '12 months';
  get diagnostics a = row_count;
  -- Test DISC: 12 meses desde que se respondió; si nunca se respondió, desde que se envió
  delete from disc_tests where coalesce(completed_at, created_at) < now() - interval '12 months';
  get diagnostics c = row_count;
  -- Evaluación cerrada: 12 meses desde el cierre. Abierta: 24 meses desde su creación. Una evaluación antigua cerrada hace poco
  -- ya no se borra antes de cumplir 12 meses desde su cierre.
  delete from assessments where (status = 'cerrada' and coalesce(closed_at, created_at) < now() - interval '12 months')
                             or (status <> 'cerrada' and created_at < now() - interval '24 months');
  get diagnostics b = row_count;
  return jsonb_build_object('files', a, 'disc', c, 'assessments', b);
end $function$;

-- ═════════════ 2. Solicitudes de privacidad: entrega verificable de la respuesta ═════════════
alter table public.privacy_requests
  add column if not exists client_key uuid,
  add column if not exists response_outbox_id uuid references public.email_outbox (id) on delete set null,
  add column if not exists response_notification_id uuid,
  -- Resultado del envío por correo, copiado aquí para que la evidencia sobreviva a la limpieza de correos (12 meses)
  add column if not exists response_delivery_status text,
  add column if not exists response_delivery_detail text not null default '',
  add column if not exists response_delivered_at timestamptz,
  add column if not exists response_seen_at timestamptz,
  add column if not exists response_seen_via text check (response_seen_via in ('cuenta', 'enlace'));
create unique index if not exists uq_privacy_requests_user_key on public.privacy_requests (user_id, client_key) where client_key is not null and user_id is not null;
create unique index if not exists uq_privacy_requests_external_key on public.privacy_requests (external_id, client_key) where client_key is not null and external_id is not null;
create index if not exists idx_privacy_requests_outbox on public.privacy_requests (response_outbox_id);

-- Estado de comunicación de la respuesta. «Comunicada» solo cuando hay evidencia: correo real enviado, aviso en la app o lectura.
create or replace function public.privacy_comm(r public.privacy_requests) returns jsonb
language sql stable security definer set search_path = public as $$
  select case
    when r.status not in ('resuelta', 'rechazada') then jsonb_build_object('status', 'sin_respuesta', 'communicated', false)
    when r.response_seen_at is not null then jsonb_build_object('status', 'leida', 'channel', r.response_seen_via, 'at', r.response_seen_at, 'communicated', true)
    when r.user_id is not null and r.response_notification_id is not null then
      jsonb_build_object('status', 'enviada', 'channel', 'aviso en la app', 'at', (select created_at from notifications where id = r.response_notification_id),
        'email', (select email_status from notifications where id = r.response_notification_id), 'communicated', true)
    when r.user_id is null and r.external_id is null and r.response_outbox_id is null and r.response_delivery_status is null then
      jsonb_build_object('status', 'registrada', 'detail', 'La persona ya no tiene cuenta ni enlace: comunícalo por otro medio', 'communicated', false)
    when r.user_id is null and r.response_outbox_id is null and r.response_delivery_status is null then
      jsonb_build_object('status', 'pendiente', 'channel', 'enlace', 'detail', 'Sin correo: la verá en su enlace «Tu proceso»', 'communicated', false)
    when r.response_delivery_status is null or r.response_delivery_status = 'enviando' then jsonb_build_object('status', 'pendiente', 'channel', 'correo', 'communicated', false)
    when r.response_delivery_status = 'enviado' then jsonb_build_object('status', 'enviada', 'channel', 'correo', 'at', r.response_delivered_at, 'communicated', true)
    when r.response_delivery_status = 'demo' then jsonb_build_object('status', 'demo', 'channel', 'correo', 'at', r.response_delivered_at, 'detail', 'Modo demostración: llegó al buzón de prueba, no a la persona', 'communicated', false)
    when r.response_delivery_status in ('simulado', 'cuenta_de_prueba') then jsonb_build_object('status', 'prueba', 'channel', 'correo', 'detail', 'Entorno o cuenta de prueba: no se envió', 'communicated', false)
    else jsonb_build_object('status', 'fallida', 'channel', 'correo', 'at', r.response_delivered_at, 'detail', coalesce(nullif(r.response_delivery_detail, ''), r.response_delivery_status), 'communicated', false)
  end
$$;
revoke all on function public.privacy_comm(public.privacy_requests) from public, anon, authenticated;

-- El resultado del correo de respuesta se copia a la solicitud
create or replace function public.privacy_outbox_result() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'privacy_response' and new.delivery_status is distinct from old.delivery_status then
    update privacy_requests set response_delivery_status = new.delivery_status, response_delivery_detail = coalesce(new.delivery_detail, ''),
      response_delivered_at = new.delivered_at where response_outbox_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists trg_privacy_outbox_result on public.email_outbox;
create trigger trg_privacy_outbox_result after update of delivery_status on public.email_outbox for each row execute function public.privacy_outbox_result();

-- Con cuenta (idempotente: la misma clave devuelve la misma solicitud)
drop function if exists public.privacy_request_create(text, text);
create or replace function public.privacy_request_create(p_kind text, p_detail text, p_key uuid default null) returns jsonb
language plpgsql security definer set search_path = public, auth as $$
declare v_id uuid; v_due timestamptz; v_name text; v_email text;
begin
  if auth.uid() is null then raise exception 'Inicia sesión'; end if;
  if p_key is not null then
    select id, due_at into v_id, v_due from privacy_requests where user_id = auth.uid() and client_key = p_key;
    if v_id is not null then return jsonb_build_object('id', v_id, 'due_at', v_due, 'repeated', true); end if;
  end if;
  if (select count(*) from privacy_requests where user_id = auth.uid() and status in ('recibida', 'en_curso')) >= 5 then
    raise exception 'Ya tienes 5 solicitudes en curso. Te responderemos pronto.'; end if;
  select trim(first_name || ' ' || last_name) into v_name from profiles where id = auth.uid();
  select email into v_email from auth.users where id = auth.uid();
  v_due := privacy_due(p_kind);
  insert into privacy_requests (user_id, email, name, kind, detail, due_at, client_key)
  values (auth.uid(), coalesce(v_email, ''), left(coalesce(v_name, ''), 120), p_kind, left(trim(coalesce(p_detail, '')), 2000), v_due, p_key) returning id into v_id;
  perform notify_users(array(select user_id from admins), 'admin_privacy_request', 'Nueva solicitud de datos personales',
    'Plazo: ' || to_char(v_due at time zone 'America/Santiago', 'DD-MM-YYYY') || '.', '/solicitudes-datos', true);
  return jsonb_build_object('id', v_id, 'due_at', v_due);
end $$;
revoke all on function public.privacy_request_create(text, text, uuid) from public, anon;
grant execute on function public.privacy_request_create(text, text, uuid) to authenticated;

-- Sin cuenta (idempotente)
drop function if exists public.public_privacy_request(uuid, text, text);
create or replace function public.public_privacy_request(p_token uuid, p_kind text, p_detail text, p_key uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e external_applicants; v_id uuid; v_due timestamptz;
begin
  select * into e from external_applicants where status_token = p_token;
  if e.id is null then raise exception 'El enlace no es válido'; end if;
  if p_key is not null then
    select id, due_at into v_id, v_due from privacy_requests where external_id = e.id and client_key = p_key;
    if v_id is not null then return jsonb_build_object('id', v_id, 'due_at', v_due, 'repeated', true); end if;
  end if;
  if (select count(*) from privacy_requests where external_id = e.id and status in ('recibida', 'en_curso')) >= 3 then
    raise exception 'Ya tienes solicitudes en curso. Te responderán pronto.'; end if;
  v_due := privacy_due(p_kind);
  insert into privacy_requests (external_id, company_id, email, name, kind, detail, due_at, client_key)
  values (e.id, e.company_id, coalesce(e.email, ''), left(e.full_name, 120), p_kind, left(trim(coalesce(p_detail, '')), 2000), v_due, p_key) returning id into v_id;
  perform notify_users(array(select user_id from company_members where company_id = e.company_id and role <> 'viewer'), 'company_privacy_request',
    split_part(trim(e.full_name), ' ', 1) || ' pidió algo sobre sus datos personales',
    'Plazo legal: ' || to_char(v_due at time zone 'America/Santiago', 'DD-MM-YYYY') || '. VINKA te ayudará a responder.',
    '/vacantes/' || e.job_id || '/externo/' || e.id, true);
  perform notify_users(array(select user_id from admins), 'admin_privacy_request', 'Nueva solicitud de datos (postulante sin cuenta)',
    'Plazo: ' || to_char(v_due at time zone 'America/Santiago', 'DD-MM-YYYY') || '.', '/solicitudes-datos', true);
  return jsonb_build_object('id', v_id, 'due_at', v_due);
end $$;
grant execute on function public.public_privacy_request(uuid, text, text, uuid) to anon, authenticated;

create or replace function public.my_privacy_requests() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'detail', detail, 'status', status, 'due_at', due_at,
    'response', response, 'created_at', created_at, 'resolved_at', resolved_at, 'seen_at', response_seen_at) order by created_at desc), '[]'::jsonb)
  from privacy_requests where user_id = auth.uid()
$$;

-- Lectura de la respuesta: queda la fecha y el canal (evidencia de que la persona la recibió)
create or replace function public.privacy_mark_seen() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null then return 0; end if;
  update privacy_requests set response_seen_at = now(), response_seen_via = 'cuenta'
    where user_id = auth.uid() and status in ('resuelta', 'rechazada') and response_seen_at is null;
  get diagnostics n = row_count; return n;
end $$;
revoke all on function public.privacy_mark_seen() from public, anon;
grant execute on function public.privacy_mark_seen() to authenticated;

create or replace function public.public_privacy_seen(p_token uuid) returns int
language plpgsql security definer set search_path = public as $$
declare v uuid; n int;
begin
  select id into v from external_applicants where status_token = p_token;
  if v is null then return 0; end if;
  update privacy_requests set response_seen_at = now(), response_seen_via = 'enlace'
    where external_id = v and status in ('resuelta', 'rechazada') and response_seen_at is null;
  get diagnostics n = row_count; return n;
end $$;
grant execute on function public.public_privacy_seen(uuid) to anon, authenticated;

create or replace function public.admin_privacy_requests() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Sin permiso'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'detail', r.detail, 'status', r.status, 'due_at', r.due_at,
    'response', r.response, 'created_at', r.created_at, 'resolved_at', r.resolved_at, 'name', r.name, 'email', r.email,
    'account', r.user_id is not null, 'company', (select display_name from companies where id = r.company_id),
    'resolved_by', (select trim(first_name || ' ' || last_name) from profiles where id = r.resolved_by),
    'comm', privacy_comm(r)) order by (r.status in ('recibida', 'en_curso')) desc, r.due_at)
    from privacy_requests r), '[]'::jsonb);
end $$;

-- Registrar la respuesta y comunicarla: aviso en la app (con cuenta) o correo con enlace a «Tu proceso» (sin cuenta).
-- El correo sigue el modo de envío (prueba, demo o real) y su resultado queda en la solicitud.
create or replace function public.admin_privacy_request_update(p_id uuid, p_status text, p_response text) returns void
language plpgsql security definer set search_path = public as $$
declare r privacy_requests; v_tok uuid; v_out uuid; v_notif uuid; v_final boolean := p_status in ('resuelta', 'rechazada');
begin
  if not is_admin() then raise exception 'Sin permiso'; end if;
  if p_status not in ('recibida', 'en_curso', 'resuelta', 'rechazada') then raise exception 'Estado no válido'; end if;
  if v_final and char_length(trim(coalesce(p_response, ''))) < 10 then
    raise exception 'Escribe la respuesta a la persona (qué se hizo o por qué no procede).'; end if;
  select * into r from privacy_requests where id = p_id for update;
  if r.id is null then raise exception 'Solicitud no encontrada'; end if;
  -- Una respuesta ya registrada solo se reenvía si cambia el texto (no duplica avisos ni correos)
  if v_final and r.status = p_status and r.response = left(trim(p_response), 3000) then return; end if;
  update privacy_requests set status = p_status, response = left(trim(coalesce(p_response, '')), 3000), updated_at = now(),
    resolved_at = case when v_final then now() end, resolved_by = case when v_final then auth.uid() end,
    response_outbox_id = null, response_notification_id = null, response_delivery_status = null, response_delivery_detail = '',
    response_delivered_at = null, response_seen_at = null, response_seen_via = null
  where id = p_id returning * into r;
  insert into audit_logs (actor_id, action, entity, entity_id, detail) values (auth.uid(), 'privacy_request_' || p_status, 'privacy_request', p_id, '{}'::jsonb);
  if not v_final then return; end if;
  if r.user_id is not null then
    perform notify_users(array[r.user_id], 'privacy_response', 'Respondimos tu solicitud sobre tus datos', left(r.response, 200), '/cuenta', true);
    select id into v_notif from notifications where user_id = r.user_id and kind = 'privacy_response' order by created_at desc limit 1;
    update privacy_requests set response_notification_id = v_notif where id = p_id;
  elsif r.external_id is not null and r.email <> '' then
    select status_token into v_tok from external_applicants where id = r.external_id;
    insert into email_outbox (company_id, kind, related_id, to_email, to_name, subject, body, link_path, extra_link_path, created_by)
    values (r.company_id, 'privacy_response', r.id, r.email, r.name, 'Respuesta a tu solicitud sobre tus datos personales',
      'Hola ' || split_part(trim(r.name), ' ', 1) || E',\n\nRespondemos tu solicitud sobre tus datos personales:\n\n' || r.response,
      '', case when v_tok is not null then '/proceso/' || v_tok else '' end, auth.uid())
    returning id into v_out;
    update privacy_requests set response_outbox_id = v_out where id = p_id;
  end if;
end $$;

-- Reintentar el correo de una respuesta que falló (no reenvía uno ya entregado: email_outbox_claim lo impide)
create or replace function public.admin_privacy_resend(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare r privacy_requests;
begin
  if not is_admin() then raise exception 'Sin permiso'; end if;
  select * into r from privacy_requests where id = p_id;
  if r.response_outbox_id is null then raise exception 'Esta respuesta no tiene un correo para reenviar'; end if;
  if r.response_delivery_status in ('enviado', 'demo', 'simulado', 'cuenta_de_prueba') then raise exception 'El correo ya se procesó; no se reenvía.'; end if;
  perform notify_event('outbox', r.response_outbox_id);
  insert into audit_logs (actor_id, action, entity, entity_id, detail) values (auth.uid(), 'privacy_response_resend', 'privacy_request', p_id, '{}'::jsonb);
  return 'reintentando';
end $$;
revoke all on function public.admin_privacy_resend(uuid) from public, anon;
grant execute on function public.admin_privacy_resend(uuid) to authenticated;

-- «Tu proceso» muestra las solicitudes de la persona y sus respuestas (seguimiento con el enlace personal)
create or replace function public.public_ext_status(p_token uuid)
 returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare e external_applicants; i external_interviews; o external_offers; cl_today date := (now() at time zone 'America/Santiago')::date; o_status text;
begin
  select * into e from external_applicants where status_token = p_token;
  if e.id is null then return null; end if;
  if e.stage not in ('descartado') then
    select * into i from external_interviews where external_id = e.id and status in ('propuesta', 'confirmada', 'pide_otro')
      and (status = 'pide_otro' or ends_at > now()) order by created_at desc limit 1;
    select * into o from external_offers where external_id = e.id and status in ('enviada', 'aceptada', 'rechazada', 'vencida') order by created_at desc limit 1;
    o_status := case when o.status = 'enviada' and o.expires_on is not null and o.expires_on < cl_today then 'vencida' else o.status end;
  end if;
  return jsonb_build_object(
    'first_name', split_part(trim(e.full_name), ' ', 1),
    'company', (select jsonb_build_object('display_name', c.display_name, 'logo_path', c.logo_path) from companies c where c.id = e.company_id),
    'job_title', (select title from jobs where id = e.job_id),
    'stage', e.stage,
    'step', case e.stage when 'nuevo' then 1 when 'contactado' then 2 when 'entrevista' then 3 when 'oferta' then 4 else 5 end,
    'since', coalesce(e.stage_changed_at, e.created_at),
    'source', coalesce(nullif(e.source, ''), 'Otro portal'),
    'interview', case when i.id is null then null else jsonb_build_object('status', i.status, 'starts_at', i.starts_at, 'ends_at', i.ends_at,
      'mode', i.mode, 'address', i.address, 'comuna', i.comuna, 'path', '/entrevista/' || i.token) end,
    'offer', case when o.id is null then null else jsonb_build_object('status', o_status, 'position', o.position, 'expires_on', o.expires_on,
      'path', '/oferta/' || o.token) end,
    'privacy_requests', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'status', r.status, 'due_at', r.due_at, 'created_at', r.created_at,
      'response', case when r.status in ('resuelta', 'rechazada') then r.response else '' end, 'resolved_at', r.resolved_at) order by r.created_at desc)
      from privacy_requests r where r.external_id = e.id), '[]'::jsonb));
end $function$;

-- La copia de datos incluye el plazo, la fecha de respuesta y cómo se comunicó cada solicitud
CREATE OR REPLACE FUNCTION public.export_my_data()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare uid uuid := auth.uid(); v_email text;
begin
  if uid is null then raise exception 'Inicia sesión'; end if;
  select email into v_email from auth.users where id = uid;
  return jsonb_build_object(
    'generado', now(),
    'responsable', 'VINKA Plataforma Laboral SpA · política de privacidad versión ' || legal_version(),
    'cuenta', (select jsonb_build_object('correo', email, 'creada', created_at) from auth.users where id = uid),
    'perfil', (select to_jsonb(p) - 'calendar_token' from profiles p where id = uid),
    'perfil_candidato', (select to_jsonb(c) from candidate_profiles c where user_id = uid),
    'aceptaciones_de_terminos', coalesce((select jsonb_agg(jsonb_build_object('version', version, 'como', source, 'fecha', accepted_at) order by accepted_at) from legal_acceptances where user_id = uid), '[]'::jsonb),
    'intereses_en_vacantes', coalesce((select jsonb_agg(jsonb_build_object('vacante', j.title, 'accion', a.action, 'respuestas', a.answers, 'fecha', a.created_at))
        from candidate_job_actions a join jobs j on j.id = a.job_id where a.candidate_id = uid), '[]'::jsonb),
    'vacantes_vistas', coalesce((select jsonb_agg(jsonb_build_object('vacante', j.title, 'fecha', v.created_at) order by v.created_at) from job_views v join jobs j on j.id = v.job_id where v.candidate_id = uid), '[]'::jsonb),
    'matches', coalesce((select jsonb_agg(jsonb_build_object('vacante', j.title, 'empresa', co.display_name, 'etapa', m.stage, 'fecha', m.created_at))
        from matches m join jobs j on j.id = m.job_id join companies co on co.id = m.company_id where m.candidate_id = uid), '[]'::jsonb),
    'historial_de_etapas', coalesce((select jsonb_agg(jsonb_build_object('vacante', j.title, 'evento', e.kind, 'a_etapa', e.detail->>'to', 'fecha', e.created_at) order by e.created_at)
        from pipeline_events e join jobs j on j.id = e.job_id where e.candidate_id = uid), '[]'::jsonb),
    -- Lo que generó el asistente de IA sobre ti (puntaje de calce y resumen) y su lógica
    'resultados_de_ia_sobre_ti', coalesce((select jsonb_agg(jsonb_build_object('vacante', j.title, 'tipo', i.kind, 'resultado', i.data, 'fecha', i.created_at) order by i.created_at)
        from ai_insights i join jobs j on j.id = i.job_id where i.candidate_id = uid), '[]'::jsonb),
    'logica_de_la_ia', 'El puntaje de calce (0 a 100) compara tu perfil laboral con los requisitos de la vacante: experiencia, estudios, habilidades, disponibilidad, ubicación y respuestas. No usa tu nombre ni tu contacto, y no decide: decide una persona. Puedes pedir una revisión humana desde Mi cuenta.',
    'mensajes_enviados', coalesce((select jsonb_agg(jsonb_build_object('texto', body, 'fecha', created_at) order by created_at) from messages where sender_id = uid), '[]'::jsonb),
    'entrevistas', coalesce((select jsonb_agg(jsonb_build_object('inicio', starts_at, 'modalidad', mode, 'estado', status)) from interviews where candidate_id = uid), '[]'::jsonb),
    'ofertas', coalesce((select jsonb_agg(to_jsonb(o) - 'created_by') from offers o where candidate_id = uid), '[]'::jsonb),
    'notificaciones', coalesce((select jsonb_agg(jsonb_build_object('titulo', title, 'texto', body, 'fecha', created_at)) from notifications where user_id = uid), '[]'::jsonb),
    'empresas', coalesce((select jsonb_agg(jsonb_build_object('empresa', co.display_name, 'rol', cm.role)) from company_members cm join companies co on co.id = cm.company_id where cm.user_id = uid), '[]'::jsonb),
    'uso_asistente_ia', coalesce((select jsonb_agg(to_jsonb(u) - 'user_id') from ai_usage u where user_id = uid), '[]'::jsonb),
    'dispositivos_con_avisos', (select count(*) from push_subscriptions where user_id = uid),
    'cv_guardados', coalesce((select jsonb_agg(jsonb_build_object('archivo', f.file_name, 'tipo', f.kind, 'version', f.version, 'nota', f.note, 'fecha', f.created_at) order by f.version) from cv_files f where f.candidate_id = uid), '[]'::jsonb),
    -- Evaluaciones y tests DISC en que participaste (el contenido lo administra la empresa que te evaluó)
    'evaluaciones_y_tests', coalesce((select jsonb_agg(jsonb_build_object('evaluacion', a.title, 'empresa', co.display_name, 'autorizacion', c.consent_at, 'como', c.consent_method,
        'test_disc', (select t.status from disc_tests t where t.assessment_candidate_id = c.id and t.status <> 'anulado' limit 1),
        'informe', exists (select 1 from assessment_reports r where r.assessment_candidate_id = c.id), 'fecha', c.created_at))
        from assessment_candidates c join assessments a on a.id = c.assessment_id join companies co on co.id = a.company_id
        where c.candidate_id = uid or (v_email <> '' and lower(c.email) = lower(v_email))), '[]'::jsonb),
    'solicitudes_sobre_tus_datos', coalesce((select jsonb_agg(jsonb_build_object('tipo', kind, 'estado', status, 'fecha', created_at, 'plazo', due_at, 'respuesta', response, 'respondida', resolved_at, 'comunicacion', privacy_comm(p)) order by created_at) from privacy_requests p where user_id = uid), '[]'::jsonb),
    'sesiones_asesoria', coalesce((select jsonb_agg(jsonb_build_object('inicio', s.starts_at, 'modalidad', s.mode, 'estado', s.status, 'resumen', s.summary)) from service_sessions s join service_requests r on r.id = s.request_id where r.candidate_id = uid), '[]'::jsonb),
    'ofertas_sugeridas', coalesce((select jsonb_agg(jsonb_build_object('cargo', k.title, 'empresa', k.company, 'estado', k.status, 'fecha', k.created_at)) from service_job_picks k join service_requests r on r.id = k.request_id where r.candidate_id = uid), '[]'::jsonb),
    'asesorias', coalesce((select jsonb_agg(jsonb_build_object('servicio', service_name, 'precio', price_clp, 'estado', status, 'objetivo', goal, 'contacto', contact_pref, 'nota', admin_note, 'fecha', created_at,
        'mensajes', coalesce((select jsonb_agg(jsonb_build_object('texto', m.body, 'archivo', m.file_name, 'mio', m.sender_id = uid, 'fecha', m.created_at) order by m.created_at) from service_messages m where m.request_id = r.id), '[]'::jsonb)))
        from service_requests r where candidate_id = uid), '[]'::jsonb),
    'nota', 'Las notas y evaluaciones internas que una empresa registró sobre tu postulación las administra esa empresa. Para pedirlas, corregirlas o borrarlas, haz una solicitud desde Mi cuenta y la gestionamos con ella.'
  );
end $function$;
