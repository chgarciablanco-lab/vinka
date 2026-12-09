-- Oferta sin cuenta: la empresa envía una carta oferta a un postulante que no tiene cuenta en VINKA; la persona la ve,
-- la acepta o la rechaza desde su enlace personal, sin registrarse. Mientras no haya dominio de correo, el correo es simulado
-- (en modo demostración llega al administrador) y la empresa comparte el enlace por WhatsApp o copiándolo.
-- No modifica las cartas oferta actuales. Cambia company_todo para sumar estas cartas a sus pendientes (con respaldo).

create table public.external_offers (
  id uuid primary key default gen_random_uuid(),
  external_id uuid not null references public.external_applicants(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  job_id uuid references public.jobs(id) on delete set null,
  position text not null check (length(trim(position)) between 2 and 120),
  salary integer check (salary is null or salary between 100000 and 100000000),
  salary_type text not null default 'liquido' check (salary_type in ('liquido', 'bruto')),
  start_date date,
  contract text not null default '' check (length(contract) <= 120),
  schedule text not null default '' check (length(schedule) <= 120),
  location text not null default '' check (length(location) <= 200),
  benefits text not null default '' check (length(benefits) <= 1500),
  message text not null default '' check (length(message) <= 2000),
  expires_on date,
  letter jsonb not null default '{}'::jsonb check (length(letter::text) <= 8000),
  status text not null default 'enviada' check (status in ('por_aprobar', 'enviada', 'aceptada', 'rechazada', 'retirada', 'vencida')),
  response_note text not null default '' check (length(response_note) <= 1000),
  responded_at timestamptz,
  token uuid not null unique default gen_random_uuid(),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  sent_at timestamptz
);
-- Una sola carta vigente por postulación externa
create unique index external_offers_one_active on public.external_offers (external_id) where status in ('por_aprobar', 'enviada');
create index external_offers_company on public.external_offers (company_id, status);
alter table public.external_offers enable row level security;
revoke all on public.external_offers from anon, authenticated;

-- Correo simulado de una carta (enviada, retirada o vencida)
create or replace function public.ext_offer_mail(p_offer uuid, p_kind text) returns uuid
language plpgsql security definer set search_path = public as $$
declare o external_offers; e external_applicants; co text; first text; subj text; txt text; v_id uuid;
begin
  select * into o from external_offers where id = p_offer;
  select * into e from external_applicants where id = o.external_id;
  select display_name into co from companies where id = o.company_id;
  first := split_part(trim(e.full_name), ' ', 1);
  if p_kind = 'ext_offer_sent' then
    subj := co || ' te envió una carta oferta: ' || o.position;
    txt := 'Hola ' || first || E',\n\n' || co || ' quiere ofrecerte el cargo de ' || o.position || E'.\n\n'
      || case when o.salary is not null then 'Renta mensual: $' || replace(to_char(o.salary, 'FM999,999,999'), ',', '.') || ' ' || case when o.salary_type = 'bruto' then 'bruto' else 'líquido' end || E'\n' else '' end
      || case when o.start_date is not null then 'Fecha de inicio: ' || to_char(o.start_date, 'DD-MM-YYYY') || E'\n' else '' end
      || case when o.expires_on is not null then 'Responde antes del: ' || to_char(o.expires_on, 'DD-MM-YYYY') || E'\n' else '' end
      || E'\nRevisa la carta completa y respóndela aquí (no necesitas crear una cuenta):';
  elsif p_kind = 'ext_offer_withdrawn' then
    subj := co || ' retiró la carta oferta: ' || o.position;
    txt := 'Hola ' || first || E',\n\n' || co || ' retiró la carta oferta para ' || o.position || E'.\n\nSi tienes dudas, contáctate con la empresa.';
  elsif p_kind = 'ext_offer_expired' then
    subj := 'Venció tu carta oferta de ' || co;
    txt := 'Hola ' || first || E',\n\nLa carta oferta de ' || co || ' para ' || o.position || E' venció sin respuesta.\n\nSi sigues interesado/a, contáctate con la empresa.';
  else
    raise exception 'Tipo de correo no válido';
  end if;
  insert into email_outbox (company_id, kind, related_id, to_email, to_name, subject, body, link_path, created_by)
  values (o.company_id, p_kind, o.id, e.email, e.full_name, subj, txt, case when p_kind = 'ext_offer_sent' then '/oferta/' || o.token else '' end, auth.uid())
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.ext_offer_mail(uuid, text) from public, anon, authenticated;

-- Deja la carta enviada: correo simulado, registro en el historial y la postulación en etapa Oferta
create or replace function public.ext_offer_deliver(p_offer uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare o external_offers;
begin
  update external_offers set status = 'enviada', sent_at = now() where id = p_offer returning * into o;
  update external_applicants set stage = 'oferta', stage_changed_at = now() where id = o.external_id and stage in ('nuevo', 'contactado', 'entrevista');
  perform log_event(o.company_id, o.job_id, null, o.external_id, 'offer_sent', jsonb_build_object('external_offer', o.id));
  return ext_offer_mail(o.id, 'ext_offer_sent');
end $$;
revoke all on function public.ext_offer_deliver(uuid) from public, anon, authenticated;

-- La empresa envía (o reemplaza) la carta oferta. Mismos datos, validaciones y aprobación interna que la carta con cuenta.
create or replace function public.ext_offer_send(p_external uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e external_applicants; v_id uuid; v_letter jsonb; needs boolean; prev external_offers; mail uuid; v_token uuid; jt text;
begin
  select * into e from external_applicants where id = p_external;
  if e.id is null or not can_manage(e.company_id) then raise exception 'No tienes permiso para enviar ofertas'; end if;
  if e.stage in ('contratado', 'descartado') then raise exception 'Este postulante ya terminó su proceso.'; end if;
  if coalesce(trim(p->>'position'), '') = '' then raise exception 'Indica el cargo que ofreces'; end if;
  if coalesce(trim(p->'letter'->>'signer_name'), '') = '' or coalesce(trim(p->'letter'->>'signer_title'), '') = '' then
    raise exception 'Indica el nombre y el cargo de quien firma la carta'; end if;
  if nullif(p->>'expires_on', '')::date < (now() at time zone 'America/Santiago')::date then raise exception 'La fecha límite para responder ya pasó.'; end if;
  v_letter := case when jsonb_typeof(p->'letter') = 'object' then jsonb_strip_nulls(jsonb_build_object(
      'intro', left(p->'letter'->>'intro', 2500), 'closing', left(p->'letter'->>'closing', 1500),
      'signer_name', left(p->'letter'->>'signer_name', 120), 'signer_title', left(p->'letter'->>'signer_title', 120),
      'city', left(p->'letter'->>'city', 80))) else '{}'::jsonb end;
  needs := exists (select 1 from companies where id = e.company_id and require_approval) and (case
    when company_parent(e.company_id) is not null and exists (select 1 from company_members where company_id = e.company_id and role = 'client')
      then coalesce((select role from company_members where company_id = e.company_id and user_id = auth.uid()), '') <> 'client'
    else not is_company_admin(e.company_id) end);
  -- Reemplazo: la carta vigente anterior queda retirada (sin correo: la persona recibe la nueva)
  select * into prev from external_offers where external_id = e.id and status in ('por_aprobar', 'enviada') for update;
  if prev.id is not null then update external_offers set status = 'retirada' where id = prev.id; end if;
  insert into external_offers (external_id, company_id, job_id, position, salary, salary_type, start_date, contract, schedule, location, benefits, message, expires_on, letter, status, created_by)
  values (e.id, e.company_id, e.job_id, trim(p->>'position'), nullif(p->>'salary', '')::int, coalesce(nullif(p->>'salary_type', ''), 'liquido'),
    nullif(p->>'start_date', '')::date, coalesce(p->>'contract', ''), coalesce(p->>'schedule', ''), coalesce(p->>'location', ''), coalesce(p->>'benefits', ''),
    coalesce(p->>'message', ''), nullif(p->>'expires_on', '')::date, v_letter, case when needs then 'por_aprobar' else 'enviada' end, auth.uid())
  returning id, token into v_id, v_token;
  if needs then
    select title into jt from jobs where id = e.job_id;
    perform log_event(e.company_id, e.job_id, null, e.id, 'offer_pending', jsonb_build_object('external_offer', v_id));
    perform notify_users(array(select unnest(company_approvers(e.company_id))), 'approval', 'Carta oferta por aprobar',
      'Hay una oferta para «' || coalesce(jt, trim(p->>'position')) || '» esperando tu aprobación.', '/vacantes/' || e.job_id || '/externo/' || e.id, false);
    return jsonb_build_object('id', v_id, 'status', 'por_aprobar', 'replaced', prev.id is not null);
  end if;
  mail := ext_offer_deliver(v_id);
  return jsonb_build_object('id', v_id, 'status', 'enviada', 'path', '/oferta/' || v_token, 'mail_id', mail, 'replaced', prev.id is not null);
end $$;
revoke all on function public.ext_offer_send(uuid, jsonb) from public, anon;
grant execute on function public.ext_offer_send(uuid, jsonb) to authenticated;

-- Aprobación interna (mismas personas que aprueban las cartas con cuenta)
create or replace function public.ext_offer_approve(p_id uuid, p_approve boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o external_offers; mail uuid;
begin
  select * into o from external_offers where id = p_id for update;
  if o.id is null or not (is_company_admin(o.company_id) or member_role(o.company_id) = 'client') then raise exception 'Solo un administrador o el cliente pueden aprobar ofertas'; end if;
  if o.status <> 'por_aprobar' then raise exception 'Esta oferta no está esperando aprobación'; end if;
  if not p_approve then
    update external_offers set status = 'retirada' where id = p_id;
    perform log_event(o.company_id, o.job_id, null, o.external_id, 'offer_rejected_internal', jsonb_build_object('external_offer', p_id));
    if o.created_by is not null then
      perform notify_users(array[o.created_by], 'approval', 'Oferta no aprobada', 'Un administrador no aprobó la carta oferta. Revisa los datos y vuelve a enviarla.', '/vacantes/' || o.job_id || '/externo/' || o.external_id, false);
    end if;
    return jsonb_build_object('status', 'retirada');
  end if;
  mail := ext_offer_deliver(p_id);
  return jsonb_build_object('status', 'enviada', 'path', '/oferta/' || o.token, 'mail_id', mail);
end $$;
revoke all on function public.ext_offer_approve(uuid, boolean) from public, anon;
grant execute on function public.ext_offer_approve(uuid, boolean) to authenticated;

-- La empresa retira la carta vigente
create or replace function public.ext_offer_withdraw(p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare o external_offers;
begin
  select * into o from external_offers where id = p_id for update;
  if o.id is null or not can_manage(o.company_id) then raise exception 'No se pudo retirar la oferta'; end if;
  if o.status not in ('enviada', 'por_aprobar') then raise exception 'Esta oferta ya no está vigente'; end if;
  update external_offers set status = 'retirada' where id = p_id;
  perform log_event(o.company_id, o.job_id, null, o.external_id, 'offer_withdrawn', jsonb_build_object('external_offer', p_id));
  if o.status = 'enviada' then return ext_offer_mail(p_id, 'ext_offer_withdrawn'); end if;
  return null;
end $$;
revoke all on function public.ext_offer_withdraw(uuid) from public, anon;
grant execute on function public.ext_offer_withdraw(uuid) to authenticated;

-- Cartas de un postulante externo, con sus correos simulados (para su ficha)
create or replace function public.ext_offers_for(p_external uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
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
                  'subject', m.subject, 'body', m.body, 'link_path', m.link_path, 'status', m.status, 'created_at', m.created_at) order by m.created_at desc)
                from email_outbox m where m.related_id = o.id), '[]'::jsonb)
    ) order by o.created_at desc) from external_offers o where o.external_id = e.id), '[]'::jsonb);
end $$;
revoke all on function public.ext_offers_for(uuid) from public, anon;
grant execute on function public.ext_offers_for(uuid) to authenticated;

-- Página pública de la carta: solo con el enlace. Muestra la carta (dirigida a la persona) y nada interno.
create or replace function public.public_ext_offer(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare o external_offers; e external_applicants; expired boolean;
begin
  select * into o from external_offers where token = p_token;
  if o.id is null or o.status = 'por_aprobar' then return null; end if;
  select * into e from external_applicants where id = o.external_id;
  expired := o.status = 'enviada' and o.expires_on is not null and o.expires_on < (now() at time zone 'America/Santiago')::date;
  return jsonb_build_object(
    'offer', jsonb_build_object('id', o.id, 'position', o.position, 'salary', o.salary, 'salary_type', o.salary_type, 'start_date', o.start_date,
      'contract', o.contract, 'schedule', o.schedule, 'location', o.location, 'benefits', o.benefits, 'message', o.message,
      'expires_on', o.expires_on, 'letter', o.letter, 'status', case when expired then 'vencida' else o.status end,
      'response_note', o.response_note, 'responded_at', o.responded_at, 'created_at', coalesce(o.sent_at, o.created_at)),
    'company', (select jsonb_build_object('display_name', c.display_name, 'legal_name', c.legal_name, 'rut', c.rut, 'comuna', c.comuna, 'region', c.region, 'website', c.website, 'logo_path', c.logo_path) from companies c where c.id = o.company_id),
    'candidate', jsonb_build_object('name', e.full_name),
    'job_title', (select title from jobs where id = o.job_id),
    'sender', (select trim(first_name || ' ' || last_name) from profiles where id = o.created_by),
    'can_respond', o.status = 'enviada' and not expired);
end $$;
revoke all on function public.public_ext_offer(uuid) from public;
grant execute on function public.public_ext_offer(uuid) to anon, authenticated;

-- La persona responde desde su enlace: acepta (queda contratada) o no acepta (con comentario opcional)
create or replace function public.public_ext_offer_respond(p_token uuid, p_accept boolean, p_note text default '') returns text
language plpgsql security definer set search_path = public as $$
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
  if p_accept then
    update external_applicants set stage = 'contratado', stage_changed_at = now() where id = e.id and stage <> 'contratado';
  end if;
  perform log_event(o.company_id, o.job_id, null, e.id, case when p_accept then 'offer_accepted' else 'offer_declined' end, jsonb_build_object('external_offer', o.id));
  perform notify_users(array(select unnest(company_staff(o.company_id, array['owner', 'admin', 'recruiter', 'client']))), 'offer_response',
    e.full_name || case when p_accept then ' aceptó la oferta' else ' no aceptó la oferta' end,
    case when note <> '' then note else o.position end, '/vacantes/' || o.job_id || '/externo/' || e.id, true);
  return case when p_accept then 'aceptada' else 'rechazada' end;
end $$;
revoke all on function public.public_ext_offer_respond(uuid, boolean, text) from public;
grant execute on function public.public_ext_offer_respond(uuid, boolean, text) to anon, authenticated;

-- Vencimiento (cada hora): queda vencida, la empresa recibe aviso y la persona un correo
create or replace function public.ext_expire_offers() returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in update external_offers set status = 'vencida'
    where status = 'enviada' and expires_on is not null and expires_on < (now() at time zone 'America/Santiago')::date returning * loop
    perform log_event(r.company_id, r.job_id, null, r.external_id, 'offer_expired', jsonb_build_object('external_offer', r.id));
    perform notify_users(array(select unnest(company_staff(r.company_id, array['owner', 'admin', 'recruiter', 'client']))), 'offer_expired',
      'Oferta vencida: ' || (select full_name from external_applicants where id = r.external_id),
      'La oferta para «' || r.position || '» venció sin respuesta. Puedes enviar una nueva desde su ficha.', '/vacantes/' || r.job_id || '/externo/' || r.external_id, false);
    perform ext_offer_mail(r.id, 'ext_offer_expired');
  end loop;
end $$;
revoke all on function public.ext_expire_offers() from public, anon, authenticated;
select cron.schedule('vinka-ofertas-sin-cuenta-vencidas', '26 * * * *', 'select public.ext_expire_offers()');

-- Pendientes del Panel: las cartas sin cuenta se suman a «por aprobar» y «vence sin respuesta». Respaldo antes de cambiar.
create schema if not exists backup;
create table if not exists backup.fn_company_todo_20261209b as select now() saved_at, pg_get_functiondef('public.company_todo(uuid)'::regprocedure) def;
revoke all on backup.fn_company_todo_20261209b from public, anon, authenticated;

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
    -- También las cartas a postulantes sin cuenta (se aprueban desde su ficha)
    select (array_agg('/vacantes/' || job_id || '/externo/' || external_id order by created_at))[1] into v_path from external_offers where company_id = p_company and status = 'por_aprobar';
    n := n + (select count(*) from external_offers where company_id = p_company and status = 'por_aprobar');
    if n > 0 then out := out || jsonb_build_object('key', 'ofertas_aprobar', 'n', n, 'label', case when n = 1 then 'carta oferta por aprobar' else 'cartas oferta por aprobar' end, 'url', coalesce('/ofertas/' || top, v_path)); end if;
  end if;

  -- Cartas oferta enviadas que vencen en 2 días o menos sin respuesta
  if manage then
    select count(*), (array_agg(id order by expires_on))[1] into n, top from offers
    where company_id = p_company and status = 'enviada' and expires_on is not null and expires_on between cl_today and cl_today + 2;
    select (array_agg('/vacantes/' || job_id || '/externo/' || external_id order by expires_on))[1] into v_path from external_offers
    where company_id = p_company and status = 'enviada' and expires_on is not null and expires_on between cl_today and cl_today + 2;
    n := n + (select count(*) from external_offers where company_id = p_company and status = 'enviada' and expires_on is not null and expires_on between cl_today and cl_today + 2);
    if n > 0 then out := out || jsonb_build_object('key', 'ofertas_vencen', 'n', n, 'label', case when n = 1 then 'carta oferta vence sin respuesta' else 'cartas oferta vencen sin respuesta' end, 'url', coalesce('/ofertas/' || top, v_path)); end if;
  end if;

  -- Vacantes esperando aprobación interna (solo administradores)
  if is_company_admin(p_company) then
    select count(*) into n from jobs where company_id = p_company and status = 'review';
    if n > 0 then out := out || jsonb_build_object('key', 'vacantes_aprobar', 'n', n, 'label', case when n = 1 then 'vacante esperando tu aprobación' else 'vacantes esperando tu aprobación' end, 'url', '#vacantes'); end if;
  end if;

  return out;
end $function$;
