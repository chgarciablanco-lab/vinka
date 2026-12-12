-- Auditoría 11-12 (hallazgo 12): la página de la entrevista sin cuenta entrega un identificador de calendario estable
-- (no revela datos internos: es un resumen md5). Así, descargar el .ics dos veces o tras reprogramar actualiza la misma cita.
create schema if not exists backup;
create table if not exists backup.fn_public_ext_interview_20261212 as select now() saved_at, pg_get_functiondef('public.public_ext_interview(uuid)'::regprocedure) def;
revoke all on backup.fn_public_ext_interview_20261212 from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.public_ext_interview(p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare i external_interviews; e external_applicants;
begin
  select * into i from external_interviews where token = p_token;
  if i.id is null or i.token_expires_at < now() then return null; end if;
  select * into e from external_applicants where id = i.external_id;
  return jsonb_build_object(
    -- Identificador estable para el calendario: el mismo para todas las entrevistas del mismo postulante y vacante (reprogramar no duplica la cita)
    'cal_uid', 'ext-' || md5(i.external_id::text || '-' || coalesce(i.job_id::text, '')),
    'first_name', split_part(trim(e.full_name), ' ', 1),
    'company', (select display_name from companies where id = i.company_id),
    'job_title', (select title from jobs where id = i.job_id),
    'starts_at', i.starts_at, 'ends_at', i.ends_at, 'mode', i.mode,
    'meeting_url', case when i.status in ('propuesta', 'confirmada') then i.meeting_url else '' end,
    'address', i.address, 'comuna', i.comuna, 'notes', i.notes,
    'status', i.status, 'candidate_note', i.candidate_note,
    'cancel_reason', case when i.status = 'cancelada' then i.cancel_reason else '' end,
    'can_respond', i.status in ('propuesta', 'confirmada') and i.starts_at > now());
end $function$;
