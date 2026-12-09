-- Entrevista sin cuenta (postulantes externos) y correos simulados.
-- La empresa propone un horario a un postulante que no tiene cuenta en VINKA; la persona confirma o pide otro
-- desde un enlace personal, sin registrarse. Mientras VINKA no tenga dominio de correo, el correo NO se envía:
-- queda guardado como «simulado» para que la empresa vea exactamente qué recibiría la persona y pueda
-- compartir el enlace por WhatsApp o copiarlo.
-- No modifica tablas ni funciones existentes: solo agrega tablas y funciones nuevas. No toca datos.

-- 1) Entrevistas de postulantes externos (separadas de las entrevistas con cuenta, que ya están probadas)
create table public.external_interviews (
  id uuid primary key default gen_random_uuid(),
  external_id uuid not null references public.external_applicants(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  job_id uuid references public.jobs(id) on delete set null,
  slot_id uuid references public.interview_slots(id) on delete set null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  mode text not null check (mode in ('online', 'presencial')),
  meeting_url text not null default '' check (char_length(meeting_url) <= 500),
  address text not null default '' check (char_length(address) <= 200),
  comuna text not null default '' check (char_length(comuna) <= 80),
  notes text not null default '' check (char_length(notes) <= 500),
  status text not null default 'propuesta' check (status in ('propuesta', 'confirmada', 'pide_otro', 'cancelada', 'realizada')),
  candidate_note text not null default '' check (char_length(candidate_note) <= 500),
  cancelled_by text check (cancelled_by in ('company', 'candidate')),
  cancel_reason text not null default '' check (char_length(cancel_reason) <= 300),
  token uuid not null unique default gen_random_uuid(),
  token_expires_at timestamptz not null,
  responded_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
-- Una sola entrevista vigente por postulación externa
create unique index external_interviews_one_active on public.external_interviews (external_id) where status in ('propuesta', 'confirmada', 'pide_otro');
create index external_interviews_company_time on public.external_interviews (company_id, starts_at);
alter table public.external_interviews enable row level security;
revoke all on public.external_interviews from anon, authenticated;

-- 2) Correos simulados: lo que VINKA enviaría. Cuando haya dominio de correo, el estado pasará a «enviado».
create table public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies(id) on delete cascade,
  kind text not null,
  related_id uuid,
  to_email text not null default '',
  to_name text not null default '',
  subject text not null,
  body text not null,
  link_path text not null default '',
  status text not null default 'simulado' check (status in ('simulado', 'enviado', 'error')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp()
);
create index email_outbox_related on public.email_outbox (related_id, created_at desc);
alter table public.email_outbox enable row level security;
revoke all on public.email_outbox from anon, authenticated;

-- Texto de fecha en hora de Chile: «martes 15 de diciembre, 10:00»
create or replace function public.fmt_cl_long(t timestamptz) returns text
language sql immutable set search_path = public as $$
  select (array['domingo','lunes','martes','miércoles','jueves','viernes','sábado'])[extract(dow from t at time zone 'America/Santiago')::int + 1]
    || ' ' || extract(day from t at time zone 'America/Santiago')::int || ' de '
    || (array['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'])[extract(month from t at time zone 'America/Santiago')::int]
    || ', ' || to_char(t at time zone 'America/Santiago', 'HH24:MI')
$$;

-- Guarda el correo simulado de una entrevista externa
create or replace function public.ext_interview_mail(p_iv uuid, p_kind text) returns uuid
language plpgsql security definer set search_path = public as $$
declare i external_interviews; e external_applicants; co text; jt text; subj text; txt text; place text; v_id uuid; first text;
begin
  select * into i from external_interviews where id = p_iv;
  select * into e from external_applicants where id = i.external_id;
  select display_name into co from companies where id = i.company_id;
  select title into jt from jobs where id = i.job_id;
  first := split_part(trim(e.full_name), ' ', 1);
  place := case when i.mode = 'online' then 'Online' || case when i.meeting_url <> '' then ': ' || i.meeting_url else ' (te enviarán el enlace)' end
           else 'Presencial: ' || nullif(trim(i.address || case when i.comuna <> '' then ', ' || i.comuna else '' end), '') end;
  if p_kind = 'ext_interview_proposed' then
    subj := co || ' te propone una entrevista' || coalesce(' para ' || jt, '');
    txt := 'Hola ' || first || E',\n\n' || co || ' te propone una entrevista' || coalesce(' para ' || jt, '') || E'.\n\n'
      || 'Cuándo: ' || fmt_cl_long(i.starts_at) || E' (hora de Chile)\n' || 'Dónde: ' || coalesce(place, 'Presencial') || E'\n'
      || case when i.notes <> '' then 'Nota de la empresa: ' || i.notes || E'\n' else '' end
      || E'\nConfirma o pide otro horario aquí (no necesitas crear una cuenta):';
  elsif p_kind = 'ext_interview_cancelled' then
    subj := co || ' canceló la entrevista' || coalesce(' para ' || jt, '');
    txt := 'Hola ' || first || E',\n\n' || co || ' canceló la entrevista del ' || fmt_cl_long(i.starts_at) || '.'
      || case when i.cancel_reason <> '' then E'\nMotivo: ' || i.cancel_reason else '' end
      || E'\n\nSi te proponen un nuevo horario, te llegará otro mensaje.';
  else
    raise exception 'Tipo de correo no válido';
  end if;
  insert into email_outbox (company_id, kind, related_id, to_email, to_name, subject, body, link_path, created_by)
  values (i.company_id, p_kind, i.id, e.email, e.full_name, subj, txt,
          case when p_kind = 'ext_interview_proposed' then '/entrevista/' || i.token else '' end, auth.uid())
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.ext_interview_mail(uuid, text) from public, anon, authenticated;

-- La empresa propone (o reprograma) una entrevista a un postulante externo.
-- p: { slot_id } para usar uno de sus bloques, o { starts_at, minutes, mode, meeting_url, address, comuna }; { notes } opcional.
create or replace function public.ext_interview_propose(p_external uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e external_applicants; s interview_slots; prev external_interviews; v_start timestamptz; v_end timestamptz; v_mode text;
  v_url text; v_addr text; v_comuna text; v_id uuid; v_token uuid; v_mail uuid; mins int;
begin
  select * into e from external_applicants where id = p_external;
  if e.id is null or not can_manage(e.company_id) then raise exception 'Postulante no encontrado'; end if;
  if e.stage in ('contratado', 'descartado') then raise exception 'Este postulante ya terminó su proceso.'; end if;
  if p ? 'slot_id' and nullif(p->>'slot_id', '') is not null then
    select * into s from interview_slots where id = (p->>'slot_id')::uuid for update;
    if s.id is null or s.company_id not in (select company_group(e.company_id)) then raise exception 'Horario no encontrado'; end if;
    if s.status <> 'open' then raise exception 'Ese horario ya no está disponible. Elige otro.'; end if;
    v_start := s.starts_at; v_end := s.ends_at; v_mode := s.mode; v_url := s.meeting_url; v_addr := s.address; v_comuna := s.comuna;
  else
    begin v_start := (p->>'starts_at')::timestamptz; exception when others then raise exception 'Indica el día y la hora de la entrevista.'; end;
    if v_start is null then raise exception 'Indica el día y la hora de la entrevista.'; end if;
    mins := coalesce(nullif(p->>'minutes', '')::int, 30);
    if mins < 10 or mins > 240 then raise exception 'La duración debe ser entre 10 minutos y 4 horas.'; end if;
    v_end := v_start + make_interval(mins => mins);
    v_mode := coalesce(nullif(p->>'mode', ''), 'online');
    if v_mode not in ('online', 'presencial') then raise exception 'Modalidad no válida'; end if;
    v_url := left(trim(coalesce(p->>'meeting_url', '')), 500);
    v_addr := left(trim(coalesce(p->>'address', '')), 200);
    v_comuna := left(trim(coalesce(p->>'comuna', '')), 80);
  end if;
  if v_start <= now() + interval '15 minutes' then raise exception 'Elige un horario con al menos 15 minutos de anticipación.'; end if;
  if v_start > now() + interval '120 days' then raise exception 'Elige una fecha dentro de los próximos 4 meses.'; end if;
  if v_mode = 'online' and v_url <> '' and v_url !~* '^https?://' then raise exception 'El enlace de la reunión debe empezar con https://'; end if;
  if v_mode = 'presencial' and v_addr = '' then raise exception 'Indica la dirección de la entrevista presencial.'; end if;

  -- Reprogramar: la entrevista vigente anterior se cancela y su horario se libera
  select * into prev from external_interviews where external_id = e.id and status in ('propuesta', 'confirmada', 'pide_otro') for update;
  if prev.id is not null then
    update external_interviews set status = 'cancelada', cancelled_by = 'company', cancel_reason = 'Reemplazada por un nuevo horario', updated_at = now() where id = prev.id;
    update interview_slots set status = 'open' where id = prev.slot_id and status = 'booked' and starts_at > now();
  end if;

  insert into external_interviews (external_id, company_id, job_id, slot_id, starts_at, ends_at, mode, meeting_url, address, comuna, notes, token_expires_at, created_by)
  values (e.id, e.company_id, e.job_id, s.id, v_start, v_end, v_mode, v_url, v_addr, v_comuna, left(trim(coalesce(p->>'notes', '')), 500), v_end + interval '7 days', auth.uid())
  returning id, token into v_id, v_token;
  -- El bloque queda reservado mientras la propuesta esté vigente
  if s.id is not null then update interview_slots set status = 'booked' where id = s.id; end if;
  v_mail := ext_interview_mail(v_id, 'ext_interview_proposed');
  return jsonb_build_object('id', v_id, 'path', '/entrevista/' || v_token, 'mail_id', v_mail, 'replaced', prev.id is not null);
end $$;
revoke all on function public.ext_interview_propose(uuid, jsonb) from public, anon;
grant execute on function public.ext_interview_propose(uuid, jsonb) to authenticated;

-- La empresa cancela la entrevista vigente
create or replace function public.ext_interview_cancel(p_id uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare i external_interviews;
begin
  select * into i from external_interviews where id = p_id for update;
  if i.id is null or not can_manage(i.company_id) then raise exception 'Entrevista no encontrada'; end if;
  if i.status not in ('propuesta', 'confirmada', 'pide_otro') then raise exception 'Esta entrevista ya no está vigente.'; end if;
  update external_interviews set status = 'cancelada', cancelled_by = 'company', cancel_reason = left(trim(coalesce(p_reason, '')), 300), updated_at = now() where id = i.id;
  update interview_slots set status = 'open' where id = i.slot_id and status = 'booked' and starts_at > now();
  return ext_interview_mail(i.id, 'ext_interview_cancelled');
end $$;
revoke all on function public.ext_interview_cancel(uuid, text) from public, anon;
grant execute on function public.ext_interview_cancel(uuid, text) to authenticated;

-- Entrevistas de un postulante externo, con sus correos simulados (para su ficha)
create or replace function public.ext_interviews_for(p_external uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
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
                  'subject', m.subject, 'body', m.body, 'link_path', m.link_path, 'status', m.status, 'created_at', m.created_at) order by m.created_at desc)
                from email_outbox m where m.related_id = i.id), '[]'::jsonb)
    ) order by i.created_at desc) from external_interviews i where i.external_id = e.id), '[]'::jsonb);
end $$;
revoke all on function public.ext_interviews_for(uuid) from public, anon;
grant execute on function public.ext_interviews_for(uuid) to authenticated;

-- Entrevistas externas de la empresa en un rango (para la Agenda)
create or replace function public.company_ext_agenda(p_company uuid, p_from timestamptz, p_to timestamptz)
returns table(id uuid, external_id uuid, slot_id uuid, job_id uuid, job_title text, name text, starts_at timestamptz, ends_at timestamptz, mode text,
  meeting_url text, address text, comuna text, status text, candidate_note text)
language sql stable security definer set search_path = public as $$
  select i.id, i.external_id, i.slot_id, i.job_id, j.title, e.full_name, i.starts_at, i.ends_at, i.mode, i.meeting_url, i.address, i.comuna, i.status, i.candidate_note
  from external_interviews i join external_applicants e on e.id = i.external_id left join jobs j on j.id = i.job_id
  where i.company_id = p_company and is_company_member(p_company) and i.status in ('propuesta', 'confirmada', 'pide_otro')
    and i.starts_at >= p_from and i.starts_at < p_to
  order by i.starts_at;
$$;
revoke all on function public.company_ext_agenda(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.company_ext_agenda(uuid, timestamptz, timestamptz) to authenticated;

-- Página pública del postulante: solo con el enlace secreto. Muestra el primer nombre, la empresa, la vacante,
-- la hora y el lugar; nunca correo, teléfono, notas internas ni otros postulantes.
create or replace function public.public_ext_interview(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare i external_interviews; e external_applicants;
begin
  select * into i from external_interviews where token = p_token;
  if i.id is null or i.token_expires_at < now() then return null; end if;
  select * into e from external_applicants where id = i.external_id;
  return jsonb_build_object(
    'first_name', split_part(trim(e.full_name), ' ', 1),
    'company', (select display_name from companies where id = i.company_id),
    'job_title', (select title from jobs where id = i.job_id),
    'starts_at', i.starts_at, 'ends_at', i.ends_at, 'mode', i.mode,
    'meeting_url', case when i.status in ('propuesta', 'confirmada') then i.meeting_url else '' end,
    'address', i.address, 'comuna', i.comuna, 'notes', i.notes,
    'status', i.status, 'candidate_note', i.candidate_note,
    'cancel_reason', case when i.status = 'cancelada' then i.cancel_reason else '' end,
    'can_respond', i.status in ('propuesta', 'confirmada') and i.starts_at > now());
end $$;
revoke all on function public.public_ext_interview(uuid) from public;
grant execute on function public.public_ext_interview(uuid) to anon, authenticated;

-- El postulante responde desde su enlace: «confirmar» o «otro» (pedir otro horario, con un comentario)
create or replace function public.public_ext_interview_respond(p_token uuid, p_action text, p_note text default '') returns text
language plpgsql security definer set search_path = public as $$
declare i external_interviews; e external_applicants; who text; note text := left(trim(coalesce(p_note, '')), 500);
begin
  select * into i from external_interviews where token = p_token for update;
  if i.id is null or i.token_expires_at < now() then raise exception 'Este enlace no es válido o ya venció.'; end if;
  if i.status = 'cancelada' then raise exception 'La empresa canceló esta entrevista.'; end if;
  if i.status not in ('propuesta', 'confirmada') or i.starts_at <= now() then raise exception 'Esta entrevista ya no se puede responder.'; end if;
  select * into e from external_applicants where id = i.external_id;
  who := e.full_name;
  if p_action = 'confirmar' then
    if i.status = 'confirmada' then return 'confirmada'; end if;
    update external_interviews set status = 'confirmada', responded_at = now(), updated_at = now() where id = i.id;
    -- La postulación avanza a Entrevista si estaba antes en el proceso
    update external_applicants set stage = 'entrevista', stage_changed_at = now() where id = e.id and stage in ('nuevo', 'contactado');
    perform notify_users(company_staff(i.company_id, array['owner', 'admin', 'recruiter']), 'ext_interview_confirmed',
      who || ' confirmó su entrevista', fmt_cl_long(i.starts_at), '/vacantes/' || i.job_id || '/externo/' || e.id, false);
    return 'confirmada';
  elsif p_action = 'otro' then
    update external_interviews set status = 'pide_otro', candidate_note = note, responded_at = now(), updated_at = now() where id = i.id;
    update interview_slots set status = 'open' where id = i.slot_id and status = 'booked' and starts_at > now();
    perform notify_users(company_staff(i.company_id, array['owner', 'admin', 'recruiter']), 'ext_interview_other',
      who || ' pide otro horario', coalesce(nullif(note, ''), 'No puede el ' || fmt_cl_long(i.starts_at)), '/vacantes/' || i.job_id || '/externo/' || e.id, false);
    return 'pide_otro';
  end if;
  raise exception 'Respuesta no válida';
end $$;
revoke all on function public.public_ext_interview_respond(uuid, text, text) from public;
grant execute on function public.public_ext_interview_respond(uuid, text, text) to anon, authenticated;
