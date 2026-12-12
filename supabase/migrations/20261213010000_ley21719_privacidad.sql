-- Ley 21.719 (revisión del 12-12-2026): versión de los textos legales aceptada, consentimiento expreso del video,
-- autorización de la propia persona para evaluaciones psicolaborales, solicitudes de derechos con plazos,
-- aviso y canal para postulantes sin cuenta, acceso más completo y plazos de conservación que faltaban.
-- Respaldo de cada función que cambia antes de reemplazarla.
create schema if not exists backup;
create table if not exists backup.fn_ley21719_20261213 as
  select now() saved_at, p.oid::regprocedure::text fn, pg_get_functiondef(p.oid) def
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname in ('handle_new_user', 'can_view_candidate_video', 'subject_detail', 'eval_set_consent',
    'public_ext_status', 'export_my_data', 'purge_old_data', 'eval_purge', 'candidates_for_job', 'eval_detail');
revoke all on backup.fn_ley21719_20261213 from public, anon, authenticated;

-- ═════════════ 1. Versión de los términos y la política (art. 12: el responsable prueba el consentimiento; art. 14 ter a) ═════════════
create or replace function public.legal_version() returns text language sql immutable as $$ select '2.0'::text $$;
grant execute on function public.legal_version() to anon, authenticated;

alter table public.profiles add column if not exists terms_version text;
create table if not exists public.legal_acceptances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  version text not null check (char_length(version) <= 20),
  source text not null check (source in ('registro', 'actualizacion')),
  accepted_at timestamptz not null default now()
);
create index if not exists idx_legal_acceptances_user on public.legal_acceptances (user_id, accepted_at desc);
alter table public.legal_acceptances enable row level security;
revoke all on public.legal_acceptances from anon, authenticated;

-- La versión aceptada se registra al crear la cuenta (solo si es la vigente)
create or replace function public.handle_new_user()
 returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare r text := coalesce(new.raw_user_meta_data->>'role','candidate');
        t text := new.raw_user_meta_data->>'team_invite';
        accepted boolean := coalesce((new.raw_user_meta_data->>'terms_accepted')::boolean, false);
        v text := case when new.raw_user_meta_data->>'terms_version' = legal_version() then legal_version() end;
begin
  if r not in ('candidate','company') then r := 'candidate'; end if;
  insert into profiles (id, role, first_name, last_name, phone, marketing_opt_in, terms_accepted_at, terms_version)
  values (new.id, r,
    coalesce(new.raw_user_meta_data->>'first_name',''),
    coalesce(new.raw_user_meta_data->>'last_name',''),
    nullif(new.raw_user_meta_data->>'phone',''),
    coalesce((new.raw_user_meta_data->>'marketing_opt_in')::boolean, false),
    case when accepted then now() end,
    case when accepted then v end);
  if accepted and v is not null then insert into legal_acceptances (user_id, version, source) values (new.id, v, 'registro'); end if;
  if r = 'candidate' then insert into candidate_profiles (user_id) values (new.id); end if;
  if r = 'company' and t ~ '^[0-9a-f-]{36}$' then
    begin perform join_company(new.id, new.email, t::uuid); exception when others then null; end;
  end if;
  return new;
end $function$;

-- Aceptar la versión vigente (cuentas creadas antes de un cambio)
create or replace function public.accept_legal(p_version text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Inicia sesión'; end if;
  if p_version is distinct from legal_version() then raise exception 'Esta versión ya no está vigente. Recarga la página.'; end if;
  if not exists (select 1 from legal_acceptances where user_id = auth.uid() and version = p_version) then
    insert into legal_acceptances (user_id, version, source) values (auth.uid(), p_version, 'actualizacion');
  end if;
  update profiles set terms_version = p_version, terms_accepted_at = now() where id = auth.uid();
  return jsonb_build_object('version', p_version);
end $$;
revoke all on function public.accept_legal(text) from public, anon;
grant execute on function public.accept_legal(text) to authenticated;

-- ═════════════ 2. Video de presentación: consentimiento expreso (rostro y voz) ═════════════
alter table public.candidate_profiles add column if not exists video_consent_at timestamptz;
create or replace function public.candidate_video_consent_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.video_path is null then new.video_consent_at := null;
  elsif new.video_path is distinct from (case when tg_op = 'UPDATE' then old.video_path end) and new.video_consent_at is null then
    raise exception 'Para publicar tu video, autoriza que VINKA lo guarde y lo muestre a empresas.';
  end if;
  return new;
end $$;
drop trigger if exists trg_candidate_video_consent on public.candidate_profiles;
create trigger trg_candidate_video_consent before insert or update of video_path, video_consent_at on public.candidate_profiles
  for each row execute function public.candidate_video_consent_guard();

-- Las empresas solo ven videos autorizados (la persona y administración siempre ven el suyo)
create or replace function public.can_view_candidate_video(owner uuid)
 returns boolean language sql stable security definer set search_path to 'public' as $function$
  select owner = auth.uid() or is_admin()
    or (exists (select 1 from candidate_profiles where user_id = owner and video_consent_at is not null) and (
      (is_verified_company_user() and exists (select 1 from candidate_profiles where user_id = owner and is_public and intro_visibility = 'all'))
      or exists (select 1 from candidate_job_actions a join jobs j on j.id = a.job_id join company_members cm on cm.company_id = j.company_id
                 join candidate_profiles cp on cp.user_id = a.candidate_id
                 where a.candidate_id = owner and a.action = 'interest' and cm.user_id = auth.uid() and cp.intro_visibility = 'all')
      or exists (select 1 from matches m join company_members cm on cm.company_id = m.company_id where m.candidate_id = owner and cm.user_id = auth.uid())));
$function$;

-- ═════════════ 3. Evaluaciones psicolaborales: autorización de la propia persona ═════════════
alter table public.assessment_candidates
  add column if not exists consent_method text check (consent_method in ('persona', 'declarado')),
  add column if not exists consent_note text check (char_length(consent_note) <= 300),
  add column if not exists consent_token_hash text,
  add column if not exists consent_token_expires timestamptz,
  add column if not exists consent_revoked_at timestamptz;
-- Las autorizaciones ya registradas fueron declaradas por el equipo
update public.assessment_candidates set consent_method = 'declarado' where consent_at is not null and consent_method is null;

-- El equipo genera un enlace para que la persona autorice (o rechace) desde su teléfono
create or replace function public.eval_consent_link(p_cand uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c assessment_candidates; v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  select * into c from assessment_candidates where id = p_cand;
  if c.id is null or not eval_can_manage(c.assessment_id) then raise exception 'Sin permiso'; end if;
  if (select status from assessments where id = c.assessment_id) = 'cerrada' then raise exception 'La evaluación está cerrada'; end if;
  update assessment_candidates set consent_token_hash = disc_hash(v_token), consent_token_expires = now() + interval '14 days' where id = p_cand;
  insert into audit_logs (actor_id, action, entity, entity_id, detail) values (auth.uid(), 'evaluation_consent_link', 'evaluation', c.assessment_id, jsonb_build_object('candidate', p_cand));
  return jsonb_build_object('token', v_token, 'expires_at', now() + interval '14 days');
end $$;
revoke all on function public.eval_consent_link(uuid) from public, anon;
grant execute on function public.eval_consent_link(uuid) to authenticated;

-- Autorización declarada por el equipo: solo con constancia de cómo se obtuvo (por ejemplo, firma en papel)
drop function if exists public.eval_set_consent(uuid);
create or replace function public.eval_set_consent(p_cand uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare v_eval uuid;
begin
  select assessment_id into v_eval from assessment_candidates where id = p_cand;
  if v_eval is null or not eval_can_manage(v_eval) then raise exception 'Sin permiso'; end if;
  if char_length(trim(coalesce(p_note, ''))) < 10 then raise exception 'Indica cómo y cuándo obtuviste la autorización (por ejemplo: «firmó autorización en papel el 10-12»).'; end if;
  update assessment_candidates set consent_by = auth.uid(), consent_at = now(), consent_method = 'declarado', consent_note = left(trim(p_note), 300), consent_revoked_at = null
    where id = p_cand and consent_at is null;
  insert into audit_logs (actor_id, action, entity, entity_id, detail) values (auth.uid(), 'evaluation_consent', 'evaluation', v_eval, jsonb_build_object('candidate', p_cand, 'method', 'declarado'));
end $$;
revoke all on function public.eval_set_consent(uuid, text) from public, anon;
grant execute on function public.eval_set_consent(uuid, text) to authenticated;

-- Página pública de autorización (sin cuenta)
create or replace function public.public_eval_consent(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c assessment_candidates; a assessments;
begin
  select * into c from assessment_candidates where consent_token_hash = disc_hash(coalesce(p_token, ''));
  if c.id is null then return jsonb_build_object('status', 'no_existe'); end if;
  select * into a from assessments where id = c.assessment_id;
  return jsonb_build_object(
    'status', case when c.consent_at is not null then 'autorizada' when c.consent_revoked_at is not null then 'rechazada'
                   when c.consent_token_expires < now() then 'vencido' else 'pendiente' end,
    'first_name', split_part(trim(c.full_name), ' ', 1),
    'company', (select display_name from companies where id = a.company_id),
    'client', nullif(a.client_name, ''), 'title', a.title,
    'closed', a.status = 'cerrada',
    'final', exists (select 1 from assessment_reports r where r.assessment_candidate_id = c.id and r.status = 'final'));
end $$;
grant execute on function public.public_eval_consent(text) to anon, authenticated;

create or replace function public.public_eval_consent_respond(p_token text, p_accept boolean) returns text
language plpgsql security definer set search_path = public as $$
declare c assessment_candidates; a assessments;
begin
  select * into c from assessment_candidates where consent_token_hash = disc_hash(coalesce(p_token, '')) for update;
  if c.id is null then raise exception 'El enlace no es válido'; end if;
  select * into a from assessments where id = c.assessment_id;
  if p_accept then
    if c.consent_token_expires < now() then raise exception 'El enlace venció. Pide uno nuevo a quien te lo envió.'; end if;
    if a.status = 'cerrada' then raise exception 'La evaluación ya terminó.'; end if;
    update assessment_candidates set consent_at = now(), consent_by = null, consent_method = 'persona', consent_note = null, consent_revoked_at = null where id = c.id;
  else
    -- Retirar o rechazar: siempre posible mientras el informe no esté cerrado (sin efecto retroactivo)
    if exists (select 1 from assessment_reports r where r.assessment_candidate_id = c.id and r.status = 'final') then
      raise exception 'El informe ya se cerró. Para pedir que se borre, escribe a la empresa o a VINKA.';
    end if;
    update assessment_candidates set consent_at = null, consent_by = null, consent_method = null, consent_revoked_at = now() where id = c.id;
  end if;
  insert into audit_logs (actor_id, action, entity, entity_id, detail)
    values (null, case when p_accept then 'evaluation_consent' else 'evaluation_consent_revoked' end, 'evaluation', c.assessment_id, jsonb_build_object('candidate', c.id, 'method', 'persona'));
  perform notify_users(array(select user_id from company_members where company_id = a.company_id and role <> 'viewer'), 'company_eval_consent',
    split_part(trim(c.full_name), ' ', 1) || case when p_accept then ' autorizó su evaluación' else ' no autorizó su evaluación' end,
    'Evaluación «' || a.title || '».', '/evaluaciones/' || a.id, false);
  return case when p_accept then 'autorizada' else 'rechazada' end;
end $$;
grant execute on function public.public_eval_consent_respond(text, boolean) to anon, authenticated;

-- ═════════════ 4. Solicitudes de derechos (arts. 4 a 11): registro con plazo ═════════════
-- Plazo del bloqueo temporal: 2 días hábiles con add_business_days (ya existente; lunes a viernes, sin feriados)
create table if not exists public.privacy_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  external_id uuid references public.external_applicants (id) on delete set null,
  company_id uuid references public.companies (id) on delete set null,
  email text not null default '' check (char_length(email) <= 200),
  name text not null default '' check (char_length(name) <= 120),
  kind text not null check (kind in ('acceso', 'rectificacion', 'supresion', 'oposicion', 'portabilidad', 'bloqueo', 'revision_humana', 'retiro_consentimiento', 'otro')),
  detail text not null default '' check (char_length(detail) <= 2000),
  status text not null default 'recibida' check (status in ('recibida', 'en_curso', 'resuelta', 'rechazada')),
  due_at timestamptz not null,
  response text not null default '' check (char_length(response) <= 3000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users (id) on delete set null
);
create index if not exists idx_privacy_requests_open on public.privacy_requests (status, due_at);
create index if not exists idx_privacy_requests_user on public.privacy_requests (user_id);
create index if not exists idx_privacy_requests_external on public.privacy_requests (external_id);
create index if not exists idx_privacy_requests_company on public.privacy_requests (company_id);
create index if not exists idx_privacy_requests_resolved_by on public.privacy_requests (resolved_by);
alter table public.privacy_requests enable row level security;
revoke all on public.privacy_requests from anon, authenticated;

create or replace function public.privacy_due(p_kind text) returns timestamptz language sql stable as $$
  select case when p_kind = 'bloqueo' then add_business_days(now(), 2) else now() + interval '30 days' end
$$;

-- Con cuenta
create or replace function public.privacy_request_create(p_kind text, p_detail text) returns jsonb
language plpgsql security definer set search_path = public, auth as $$
declare v_id uuid; v_due timestamptz; v_name text; v_email text;
begin
  if auth.uid() is null then raise exception 'Inicia sesión'; end if;
  if (select count(*) from privacy_requests where user_id = auth.uid() and status in ('recibida', 'en_curso')) >= 5 then
    raise exception 'Ya tienes 5 solicitudes en curso. Te responderemos pronto.'; end if;
  select trim(first_name || ' ' || last_name) into v_name from profiles where id = auth.uid();
  select email into v_email from auth.users where id = auth.uid();
  v_due := privacy_due(p_kind);
  insert into privacy_requests (user_id, email, name, kind, detail, due_at)
  values (auth.uid(), coalesce(v_email, ''), left(coalesce(v_name, ''), 120), p_kind, left(trim(coalesce(p_detail, '')), 2000), v_due) returning id into v_id;
  perform notify_users(array(select user_id from admins), 'admin_privacy_request', 'Nueva solicitud de datos personales',
    'Plazo: ' || to_char(v_due at time zone 'America/Santiago', 'DD-MM-YYYY') || '.', '/solicitudes-datos', true);
  return jsonb_build_object('id', v_id, 'due_at', v_due);
end $$;
revoke all on function public.privacy_request_create(text, text) from public, anon;
grant execute on function public.privacy_request_create(text, text) to authenticated;

create or replace function public.my_privacy_requests() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'detail', detail, 'status', status, 'due_at', due_at,
    'response', response, 'created_at', created_at, 'resolved_at', resolved_at) order by created_at desc), '[]'::jsonb)
  from privacy_requests where user_id = auth.uid()
$$;
revoke all on function public.my_privacy_requests() from public, anon;
grant execute on function public.my_privacy_requests() to authenticated;

-- Sin cuenta: desde su página «Tu proceso». La empresa es responsable de esos datos: se le avisa y VINKA la apoya.
create or replace function public.public_privacy_request(p_token uuid, p_kind text, p_detail text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e external_applicants; v_id uuid; v_due timestamptz;
begin
  select * into e from external_applicants where status_token = p_token;
  if e.id is null then raise exception 'El enlace no es válido'; end if;
  if (select count(*) from privacy_requests where external_id = e.id and status in ('recibida', 'en_curso')) >= 3 then
    raise exception 'Ya tienes solicitudes en curso. Te responderán pronto.'; end if;
  v_due := privacy_due(p_kind);
  insert into privacy_requests (external_id, company_id, email, name, kind, detail, due_at)
  values (e.id, e.company_id, coalesce(e.email, ''), left(e.full_name, 120), p_kind, left(trim(coalesce(p_detail, '')), 2000), v_due) returning id into v_id;
  perform notify_users(array(select user_id from company_members where company_id = e.company_id and role <> 'viewer'), 'company_privacy_request',
    split_part(trim(e.full_name), ' ', 1) || ' pidió algo sobre sus datos personales',
    'Plazo legal: ' || to_char(v_due at time zone 'America/Santiago', 'DD-MM-YYYY') || '. VINKA te ayudará a responder.',
    '/vacantes/' || e.job_id || '/externo/' || e.id, true);
  perform notify_users(array(select user_id from admins), 'admin_privacy_request', 'Nueva solicitud de datos (postulante sin cuenta)',
    'Plazo: ' || to_char(v_due at time zone 'America/Santiago', 'DD-MM-YYYY') || '.', '/solicitudes-datos', true);
  return jsonb_build_object('id', v_id, 'due_at', v_due);
end $$;
grant execute on function public.public_privacy_request(uuid, text, text) to anon, authenticated;

-- Administración de VINKA
create or replace function public.admin_privacy_requests() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Sin permiso'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'detail', r.detail, 'status', r.status, 'due_at', r.due_at,
    'response', r.response, 'created_at', r.created_at, 'resolved_at', r.resolved_at, 'name', r.name, 'email', r.email,
    'account', r.user_id is not null, 'company', (select display_name from companies where id = r.company_id),
    'resolved_by', (select trim(first_name || ' ' || last_name) from profiles where id = r.resolved_by)) order by (r.status in ('recibida', 'en_curso')) desc, r.due_at)
    from privacy_requests r), '[]'::jsonb);
end $$;
revoke all on function public.admin_privacy_requests() from public, anon;
grant execute on function public.admin_privacy_requests() to authenticated;

create or replace function public.admin_privacy_request_update(p_id uuid, p_status text, p_response text) returns void
language plpgsql security definer set search_path = public as $$
declare r privacy_requests;
begin
  if not is_admin() then raise exception 'Sin permiso'; end if;
  if p_status not in ('recibida', 'en_curso', 'resuelta', 'rechazada') then raise exception 'Estado no válido'; end if;
  if p_status in ('resuelta', 'rechazada') and char_length(trim(coalesce(p_response, ''))) < 10 then
    raise exception 'Escribe la respuesta a la persona (qué se hizo o por qué no procede).'; end if;
  update privacy_requests set status = p_status, response = left(trim(coalesce(p_response, '')), 3000), updated_at = now(),
    resolved_at = case when p_status in ('resuelta', 'rechazada') then now() end,
    resolved_by = case when p_status in ('resuelta', 'rechazada') then auth.uid() end
  where id = p_id returning * into r;
  if r.id is null then raise exception 'Solicitud no encontrada'; end if;
  insert into audit_logs (actor_id, action, entity, entity_id, detail) values (auth.uid(), 'privacy_request_' || p_status, 'privacy_request', p_id, '{}'::jsonb);
  if r.user_id is not null and p_status in ('resuelta', 'rechazada') then
    perform notify_users(array[r.user_id], 'privacy_response', 'Respondimos tu solicitud sobre tus datos', left(r.response, 200), '/cuenta', true);
  end if;
end $$;
revoke all on function public.admin_privacy_request_update(uuid, text, text) from public, anon;
grant execute on function public.admin_privacy_request_update(uuid, text, text) to authenticated;

-- ═════════════ 5. «Tu proceso» informa la fuente de los datos (art. 14 ter j) ═════════════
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
    -- De dónde obtuvo la empresa los datos: su página de empleos u otro portal
    'source', coalesce(nullif(e.source, ''), 'Otro portal'),
    'interview', case when i.id is null then null else jsonb_build_object('status', i.status, 'starts_at', i.starts_at, 'ends_at', i.ends_at,
      'mode', i.mode, 'address', i.address, 'comuna', i.comuna, 'path', '/entrevista/' || i.token) end,
    'offer', case when o.id is null then null else jsonb_build_object('status', o_status, 'position', o.position, 'expires_on', o.expires_on,
      'path', '/oferta/' || o.token) end);
end $function$;

-- ═════════════ 6. Acceso más completo (art. 5) ═════════════
create or replace function public.export_my_data()
 returns jsonb language plpgsql stable security definer set search_path to 'public', 'auth' as $function$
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
    'solicitudes_sobre_tus_datos', coalesce((select jsonb_agg(jsonb_build_object('tipo', kind, 'estado', status, 'fecha', created_at, 'respuesta', response)) from privacy_requests where user_id = uid), '[]'::jsonb),
    'sesiones_asesoria', coalesce((select jsonb_agg(jsonb_build_object('inicio', s.starts_at, 'modalidad', s.mode, 'estado', s.status, 'resumen', s.summary)) from service_sessions s join service_requests r on r.id = s.request_id where r.candidate_id = uid), '[]'::jsonb),
    'ofertas_sugeridas', coalesce((select jsonb_agg(jsonb_build_object('cargo', k.title, 'empresa', k.company, 'estado', k.status, 'fecha', k.created_at)) from service_job_picks k join service_requests r on r.id = k.request_id where r.candidate_id = uid), '[]'::jsonb),
    'asesorias', coalesce((select jsonb_agg(jsonb_build_object('servicio', service_name, 'precio', price_clp, 'estado', status, 'objetivo', goal, 'contacto', contact_pref, 'nota', admin_note, 'fecha', created_at,
        'mensajes', coalesce((select jsonb_agg(jsonb_build_object('texto', m.body, 'archivo', m.file_name, 'mio', m.sender_id = uid, 'fecha', m.created_at) order by m.created_at) from service_messages m where m.request_id = r.id), '[]'::jsonb)))
        from service_requests r where candidate_id = uid), '[]'::jsonb),
    'nota', 'Las notas y evaluaciones internas que una empresa registró sobre tu postulación las administra esa empresa. Para pedirlas, corregirlas o borrarlas, haz una solicitud desde Mi cuenta y la gestionamos con ella.'
  );
end $function$;

-- ═════════════ 7. Plazos de conservación que faltaban (arts. 3 c y 14 quáter) ═════════════
create or replace function public.purge_old_data()
 returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare cutoff timestamptz := now() - interval '12 months'; idle timestamptz := now() - interval '24 months'; n1 int; n2 int; n3 int; n4 int; n5 int;
begin
  delete from external_applicants where linked_user_id is null and stage_changed_at < cutoff and created_at < cutoff;
  get diagnostics n1 = row_count;
  -- Procesos cerrados hace 12 meses, y procesos sin ningún movimiento en 24 meses (abiertos pero abandonados)
  with old as (select job_id, candidate_id from matches where stage in ('descartado','contratado') and stage_changed_at < cutoff
               union select job_id, candidate_id from matches where coalesce(stage_changed_at, created_at) < idle
               union select a.job_id, a.candidate_id from candidate_job_actions a join jobs j on j.id = a.job_id where j.status = 'closed' and j.updated_at < cutoff
               union select a.job_id, a.candidate_id from candidate_job_actions a where a.created_at < idle
                 and not exists (select 1 from matches m where m.job_id = a.job_id and m.candidate_id = a.candidate_id and coalesce(m.stage_changed_at, m.created_at) >= idle))
  delete from candidate_notes n using old where n.job_id = old.job_id and n.candidate_id = old.candidate_id;
  get diagnostics n2 = row_count;
  with old as (select job_id, candidate_id from matches where stage in ('descartado','contratado') and stage_changed_at < cutoff
               union select job_id, candidate_id from matches where coalesce(stage_changed_at, created_at) < idle
               union select a.job_id, a.candidate_id from candidate_job_actions a join jobs j on j.id = a.job_id where j.status = 'closed' and j.updated_at < cutoff
               union select a.job_id, a.candidate_id from candidate_job_actions a where a.created_at < idle
                 and not exists (select 1 from matches m where m.job_id = a.job_id and m.candidate_id = a.candidate_id and coalesce(m.stage_changed_at, m.created_at) >= idle))
  delete from evaluations v using old where v.job_id = old.job_id and v.candidate_id = old.candidate_id;
  get diagnostics n3 = row_count;
  delete from ai_insights where created_at < cutoff;
  delete from job_views where created_at < idle;
  delete from ai_usage where day < (now() - interval '90 days')::date;
  delete from notifications where created_at < cutoff and read_at is not null;
  -- Registros que no tenían plazo
  delete from email_outbox where created_at < cutoff;
  get diagnostics n4 = row_count;
  delete from ai_log where created_at < idle;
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
  delete from assessment_files f using assessments e where e.id = f.assessment_id and e.created_at < now() - interval '12 months';
  get diagnostics a = row_count;
  -- Tests DISC: 12 meses desde que se respondieron (lo que se le dice a la persona al aceptar)
  delete from disc_tests where coalesce(completed_at, created_at) < now() - interval '12 months';
  get diagnostics c = row_count;
  -- Evaluaciones: 12 meses después de cerradas, o 24 meses desde que se crearon si nunca se cerraron
  delete from assessments where (status = 'cerrada' and closed_at < now() - interval '12 months') or created_at < now() - interval '24 months';
  get diagnostics b = row_count;
  return jsonb_build_object('files', a, 'disc', c, 'assessments', b);
end $function$;

-- La ficha muestra «tiene video» solo si el video está autorizado (si no, la empresa no podría verlo)
CREATE OR REPLACE FUNCTION public.subject_detail(p_job uuid, p_candidate uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare j jobs; m matches; a candidate_job_actions; cp candidate_profiles; p profiles; matched boolean; res jsonb;
begin
  select * into j from jobs where id = p_job;
  if j.id is null or not (is_company_member(j.company_id) or is_job_collaborator(j.id)) then raise exception 'Vacante no encontrada'; end if;
  select * into m from matches where job_id = p_job and candidate_id = p_candidate;
  select * into a from candidate_job_actions where job_id = p_job and candidate_id = p_candidate;
  if m.id is null and (a.candidate_id is null or a.action <> 'interest')
     and not exists (select 1 from company_candidate_actions where job_id = p_job and candidate_id = p_candidate) then
    raise exception 'Este candidato no participa en la vacante'; end if;
  select * into cp from candidate_profiles where user_id = p_candidate;
  select * into p from profiles where id = p_candidate;
  matched := m.id is not null;
  res := jsonb_build_object(
    'kind', case when matched then 'match' else 'interesado' end,
    'job', jsonb_build_object('id', j.id, 'title', j.title, 'questions', j.questions, 'company_id', j.company_id, 'area', j.area, 'level', j.level),
    'can_manage', can_manage(j.company_id), 'my_id', auth.uid(),
    'match', case when matched then jsonb_build_object('id', m.id, 'stage', m.stage, 'closed', m.closed, 'created_at', m.created_at, 'contact_shared', m.contact_shared) end,
    'candidate', jsonb_build_object('id', p_candidate,
      'name', case when matched then trim(p.first_name || ' ' || p.last_name) else trim(p.first_name || ' ' || left(p.last_name,1) || case when p.last_name <> '' then '.' else '' end) end,
      'headline', cp.headline, 'region', cp.region, 'comuna', cp.comuna, 'availability', cp.availability, 'modalities', cp.modalities,
      'schedules', cp.schedules, 'has_experience', cp.has_experience, 'experiences', cp.experiences, 'education', cp.education, 'skills', cp.skills,
      'bio', case when matched or cp.intro_visibility = 'all' then cp.bio else '' end, 'has_video', cp.video_path is not null and cp.video_consent_at is not null,
      'phone', case when m.contact_shared then p.phone end,
      'email', case when m.contact_shared then (select email from auth.users where id = p_candidate) end),
    'applied_at', case when a.action = 'interest' then a.created_at end,
    'answers', coalesce((select jsonb_agg(jsonb_build_object('text', q->>'text', 'type', q->>'type', 'answer', a.answers->>(q->>'id'),
                 'ko', q->>'knockout' in ('si','no') and a.answers->>(q->>'id') = q->>'knockout')) from jsonb_array_elements(j.questions) q), '[]'::jsonb),
    'knocked_out', knocked_out(j.questions, a.answers),
    'evaluations', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'author_id', e.author_id, 'author', trim(ap.first_name || ' ' || ap.last_name),
                 'scores', e.scores, 'overall', e.overall, 'recommendation', e.recommendation, 'note', e.note, 'updated_at', e.updated_at) order by e.updated_at desc)
                 from evaluations e left join profiles ap on ap.id = e.author_id where e.job_id = p_job and e.candidate_id = p_candidate), '[]'::jsonb),
    'notes', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'author_id', n.author_id, 'author', trim(ap.first_name || ' ' || ap.last_name),
                 'body', n.body, 'created_at', n.created_at) order by n.created_at)
                 from candidate_notes n left join profiles ap on ap.id = n.author_id where n.job_id = p_job and n.candidate_id = p_candidate), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('kind', ev.kind, 'detail', ev.detail, 'at', ev.created_at, 'actor', trim(ap.first_name || ' ' || ap.last_name)) order by ev.created_at desc)
                 from (select * from pipeline_events where job_id = p_job and candidate_id = p_candidate order by created_at desc limit 60) ev left join profiles ap on ap.id = ev.actor_id), '[]'::jsonb),
    'tags', coalesce((select jsonb_agg(tag order by tag) from candidate_tags where company_id = j.company_id and subject_id = p_candidate), '[]'::jsonb),
    'ai', coalesce((select jsonb_object_agg(kind, data || jsonb_build_object('at', created_at)) from ai_insights where job_id = p_job and candidate_id = p_candidate), '{}'::jsonb),
    'offer', (select to_jsonb(o) from offers o where o.match_id = m.id order by created_at desc limit 1),
    'interviews', coalesce((select jsonb_agg(jsonb_build_object('starts_at', i.starts_at, 'mode', i.mode, 'status', i.status) order by i.starts_at desc) from interviews i where i.match_id = m.id), '[]'::jsonb),
    'team', coalesce((select jsonb_agg(jsonb_build_object('id', cm.user_id, 'name', trim(tp.first_name || ' ' || tp.last_name))) from company_members cm join profiles tp on tp.id = cm.user_id where cm.company_id = j.company_id), '[]'::jsonb)
  );
  -- Colaborador invitado (no es del equipo de la empresa): vista reducida
  if not is_company_member(j.company_id) then
    res := res || jsonb_build_object(
      'candidate', (res->'candidate') - 'phone' - 'email',
      'evaluations', '[]'::jsonb, 'notes', '[]'::jsonb, 'tags', '[]'::jsonb, 'ai', '{}'::jsonb,
      'offer', null, 'can_manage', false, 'collab_view', true);
  end if;
  return res;
end $function$;

-- Búsqueda de candidatos: «tiene video» solo con video autorizado
CREATE OR REPLACE FUNCTION public.candidates_for_job(p_job uuid, p_broad boolean DEFAULT false)
 RETURNS TABLE(candidate_id uuid, display_name text, initials text, headline text, region text, comuna text, availability text, modalities text[], schedules text[], has_experience boolean, experiences jsonb, education jsonb, skills text[], bio text, has_video boolean, already_interested boolean, score integer, reasons text[], out_of_profile boolean, featured boolean, promotion_id uuid, role_label text, areas text[], locations text[], relocate text, salary_min integer, salary_max integer, salary_in_range boolean, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare j jobs;
begin
  select * into j from jobs where id = p_job;
  if j.id is null or not is_company_member(j.company_id) or j.status <> 'published'
     or not exists (select 1 from companies where id = j.company_id and verification_status = 'verified') then return; end if;
  return query
  with base as (
    select cp.*, p.first_name, p.last_name,
      exists (select 1 from candidate_job_actions a where a.job_id = j.id and a.candidate_id = cp.user_id and a.action = 'interest') as interested,
      role_fit(cp.role_family, cp.role_related, cp.role_level, j.role_family, j.role_related, j.role_level) as rf,
      (cp.headline <> '' and exists (select 1 from unnest(regexp_split_to_array(lower(j.title), '\s+')) w
         where length(w) > 3 and lower(cp.headline) like '%'||w||'%')) as word_hit,
      array_remove(array[
        case when cp.role_family is not null and cp.role_family = j.role_family then 'Mismo tipo de cargo'
             when role_fit(cp.role_family, cp.role_related, cp.role_level, j.role_family, j.role_related, j.role_level) > 0 then 'Cargo afín' end,
        case when cp.role_level is not null and cp.role_level = j.role_level then 'Nivel adecuado' end,
        case when j.area <> '' and j.area = any(cp.areas) then 'Área' end,
        case when j.comuna <> '' and (j.comuna = cp.comuna or j.comuna = any(cp.locations)) then 'Comuna'
             when j.region <> '' and j.region = cp.region then 'Región' end,
        case when j.modality <> '' and j.modality = any(cp.modalities) then 'Modalidad' end,
        case when j.schedule <> '' and j.schedule = any(cp.schedules) then 'Jornada' end,
        case when cp.salary_expectation is not null and j.salary_max is not null and j.salary_type = 'liquido'
              and cp.salary_expectation <= j.salary_max then 'Renta en rango' end
      ], null) as why,
      case when cp.is_public then (select pp.id from promotions pp where pp.candidate_id = cp.user_id and pp.target = 'profile' and pp.status = 'activa' and pp.ends_at > now() limit 1) end as promo,
      salary_band(cp.salary_expectation) as band,
      case when cp.salary_expectation is not null and j.salary_max is not null and j.salary_type = 'liquido' then cp.salary_expectation <= j.salary_max end as in_range
    from candidate_profiles cp join profiles p on p.id = cp.user_id
    where cp.onboarding_done
      and not exists (select 1 from company_candidate_actions x where x.job_id = j.id and x.candidate_id = cp.user_id)
  ), ranked as (
    select b.*, (coalesce(b.rf, case when b.word_hit or (j.area <> '' and j.area = any(b.areas)) then 1 else -1 end) >= 0) as fits from base b
  ), numbered as (
    select b.*, row_number() over (partition by b.interested, (b.promo is not null)
      order by coalesce(b.rf, 0) desc, coalesce(array_length(b.why,1),0) desc, md5(b.user_id::text || current_date::text), b.updated_at desc) - 1 as k
    from ranked b where (b.is_public or b.interested) and b.fits = not p_broad
  )
  select b.user_id, trim(b.first_name || ' ' || left(b.last_name,1) || case when b.last_name <> '' then '.' else '' end),
    upper(left(b.first_name,1) || left(b.last_name,1)), b.headline, b.region, b.comuna, b.availability, b.modalities, b.schedules,
    b.has_experience, b.experiences, b.education, b.skills,
    case when b.intro_visibility = 'all' then b.bio else '' end,
    (b.video_path is not null and b.video_consent_at is not null and b.intro_visibility = 'all'),
    b.interested, coalesce(b.rf, 0) * 10 + coalesce(array_length(b.why,1),0), b.why, not b.fits, b.promo is not null, b.promo,
    b.role_label, b.areas, b.locations, b.relocate, lower(b.band), upper(b.band), b.in_range, b.updated_at
  from numbered b
  order by b.interested desc, promo_slot(b.promo is not null, b.k), coalesce(b.rf, 0) desc, coalesce(array_length(b.why,1),0) desc, b.updated_at desc
  limit 50;
end $function$;

-- Ficha de evaluación: cómo se obtuvo la autorización (la persona por enlace, o declarada con constancia)
CREATE OR REPLACE FUNCTION public.eval_detail(p_eval uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare e assessments; mng boolean;
begin
  select * into e from assessments where id = p_eval;
  if e.id is null or not eval_can_view(p_eval) then raise exception 'Evaluación no encontrada'; end if;
  mng := can_manage(e.company_id);
  return jsonb_build_object(
    'id', e.id, 'title', e.title, 'client_name', e.client_name, 'job_id', e.job_id, 'status', e.status, 'company_id', e.company_id,
    'company', (select display_name from companies where id = e.company_id), 'company_logo', (select logo_path from companies where id = e.company_id),
    'job_profile', case when mng then e.job_profile else '' end,
    'can_manage', mng, 'created_at', e.created_at, 'usage', my_report_usage(e.company_id),
    'comparison', eval_latest_comparison(e.id, not mng),
    'shared_files', case when mng then coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'name', f.name, 'path', f.path, 'size', f.size_bytes,
        'has_text', coalesce(f.text_content, '') <> '', 'created_at', f.created_at) order by f.created_at)
      from assessment_files f where f.assessment_id = e.id and f.assessment_candidate_id is null), '[]'::jsonb) else '[]'::jsonb end,
    'candidates', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'full_name', c.full_name, 'email', case when mng then c.email else '' end,
        'candidate_id', c.candidate_id, 'consent_at', c.consent_at, 'consent_by', short_name(c.consent_by), 'consent_method', c.consent_method, 'consent_note', c.consent_note, 'consent_revoked_at', c.consent_revoked_at, 'consent_link_expires', c.consent_token_expires,
        'files', case when mng then coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'name', f.name, 'path', f.path, 'size', f.size_bytes,
            'has_text', coalesce(f.text_content, '') <> '', 'created_at', f.created_at) order by f.created_at)
          from assessment_files f where f.assessment_candidate_id = c.id), '[]'::jsonb) else '[]'::jsonb end,
        'disc', disc_summary(c.id, mng),
        'report', eval_latest_report(c.id, not mng)) order by c.created_at)
      from assessment_candidates c where c.assessment_id = e.id), '[]'::jsonb));
end $function$;
