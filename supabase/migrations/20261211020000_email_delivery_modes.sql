-- Auditoría 10-12 (hallazgo 2): despacho de correos del ATS con modos explícitos y resultado real.
--  - private.config «email_mode»: prueba (no se envía), demo (solo al buzón de prueba) o real (al destinatario).
--    Se fija en «demo» para conservar el comportamiento actual de producción; staging y pruebas usan «prueba».
--  - email_outbox registra el resultado real (simulado, demo, enviado, sin_configurar, sin_destinatario, error_proveedor) y su detalle.
--  - email_outbox_claim: la función de correos «toma» cada correo una sola vez (reintentar no duplica envíos).
--  - La ficha recibe el estado de despacho de cada correo para mostrarlo.

insert into private.config (key, value) values ('email_mode', 'demo') on conflict (key) do nothing;

alter table public.email_outbox add column if not exists delivery_detail text not null default '';

create or replace function public.email_outbox_claim(p_id uuid) returns public.email_outbox
language plpgsql security definer set search_path = public as $$
declare r email_outbox;
begin
  update email_outbox set delivery_status = 'enviando', delivered_at = now()
  where id = p_id and (delivery_status is null or delivery_status in ('sin_configurar', 'error_proveedor')
    -- un intento que quedó a medias (la función se cortó) se puede retomar después de 10 minutos
    or (delivery_status = 'enviando' and delivered_at < now() - interval '10 minutes'))
  returning * into r;
  return r;
end $$;
revoke all on function public.email_outbox_claim(uuid) from public, anon, authenticated;

create schema if not exists backup;
create table if not exists backup.fn_ext_interviews_for_20261211 as select now() saved_at, pg_get_functiondef('public.ext_interviews_for(uuid)'::regprocedure) def;
create table if not exists backup.fn_ext_offers_for_20261211 as select now() saved_at, pg_get_functiondef('public.ext_offers_for(uuid)'::regprocedure) def;
revoke all on backup.fn_ext_interviews_for_20261211, backup.fn_ext_offers_for_20261211 from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.ext_interviews_for(p_external uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare e external_applicants;
begin
  select * into e from external_applicants where id = p_external;
  if e.id is null or not is_company_member(e.company_id) then raise exception 'Postulante no encontrado'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', i.id, 'status', i.status, 'starts_at', i.starts_at, 'ends_at', i.ends_at, 'mode', i.mode, 'meeting_url', i.meeting_url,
      'address', i.address, 'comuna', i.comuna, 'notes', i.notes, 'candidate_note', i.candidate_note, 'cancelled_by', i.cancelled_by,
      'cancel_reason', i.cancel_reason, 'responded_at', i.responded_at, 'created_at', i.created_at,
      'path', case when i.status in ('propuesta', 'confirmada', 'pide_otro') then '/entrevista/' || i.token end,
      'mails', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'to_email', m.to_email, 'to_name', m.to_name,
                  'subject', m.subject, 'body', m.body, 'link_path', m.link_path, 'status', m.status, 'delivery_status', coalesce(m.delivery_status, 'pendiente'), 'created_at', m.created_at) order by m.created_at desc)
                from email_outbox m where m.related_id = i.id), '[]'::jsonb)
    ) order by i.created_at desc) from external_interviews i where i.external_id = e.id), '[]'::jsonb);
end $function$;

CREATE OR REPLACE FUNCTION public.ext_offers_for(p_external uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare e external_applicants;
begin
  select * into e from external_applicants where id = p_external;
  if e.id is null or not is_company_member(e.company_id) then raise exception 'Postulante no encontrado'; end if;
  return coalesce((select jsonb_agg(to_jsonb(o) - 'token' - 'created_by' || jsonb_build_object(
      'expired', o.status = 'enviada' and o.expires_on is not null and o.expires_on < (now() at time zone 'America/Santiago')::date,
      'path', case when o.status in ('enviada', 'aceptada', 'rechazada', 'vencida') then '/oferta/' || o.token end,
      'sender', (select trim(first_name || ' ' || last_name) from profiles where id = o.created_by),
      'can_approve', o.status = 'por_aprobar' and (is_company_admin(o.company_id) or member_role(o.company_id) = 'client'),
      'mails', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'to_email', m.to_email, 'to_name', m.to_name,
                  'subject', m.subject, 'body', m.body, 'link_path', m.link_path, 'status', m.status, 'delivery_status', coalesce(m.delivery_status, 'pendiente'), 'created_at', m.created_at) order by m.created_at desc)
                from email_outbox m where m.related_id = o.id), '[]'::jsonb)
    ) order by o.created_at desc) from external_offers o where o.external_id = e.id), '[]'::jsonb);
end $function$;
