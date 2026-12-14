-- Esquema propio del simulador (solo en vinka-simulator; nunca en producción). Idempotente.
-- sim.runs: cada ejecución del simulador · sim.journal: cada acción, para reanudar sin duplicar · sim.opinions: opinión y
-- notas diarias de cada asistente. Se accede solo con la clave de servicio, por funciones public.sim_* (el esquema sim no está
-- expuesto en la API). Buckets privados «informes» y «evidencias».
do $g$ begin
  if coalesce((select value from private.config where key = 'entorno'), '') <> 'simulador' then
    raise exception 'sim_schema.sql solo se aplica en el proyecto del simulador';
  end if;
end $g$;

create schema if not exists sim;
revoke all on schema sim from public, anon, authenticated;

create table if not exists sim.runs (
  run_id text primary key,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'en_curso' check (status in ('en_curso', 'terminada', 'fallida', 'interrumpida')),
  sim_day int check (sim_day between 0 and 31),
  commit_sha text,
  seed bigint,
  detail jsonb not null default '{}'
);

create table if not exists sim.journal (
  id bigserial primary key,
  key text not null unique,                       -- día:usuario:acción:n
  run_id text references sim.runs (run_id),
  sim_day int not null check (sim_day between 0 and 31),
  actor text not null,                            -- usuario ficticio
  action text not null,
  method text not null check (method in ('navegador', 'api')),
  status text not null default 'iniciada' check (status in ('iniciada', 'terminada', 'fallida', 'omitida')),
  attempts int not null default 1,
  detail jsonb not null default '{}',
  error text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists journal_day on sim.journal (sim_day, status);

-- Criterios de evaluación sobre 10 (los mismos todo el mes)
create or replace function sim.criterios() returns text[] language sql immutable as $$
  select array['diseno_visual', 'facilidad_uso', 'experiencia_movil', 'experiencia_escritorio', 'funcionamiento_ats',
               'experiencia_consultor', 'rendimiento', 'estabilidad', 'calidad_informes', 'potencial_comercial',
               'seguridad_privacidad', 'competitividad', 'preparacion_lanzamiento', 'evaluacion_general']
$$;

create table if not exists sim.opinions (
  id bigserial primary key,
  jornada date not null,                          -- día evaluado (hora de Chile)
  assistant text not null check (assistant in ('claude', 'chatgpt', 'gemini')),
  resumen text not null,
  -- {"diseno_visual": {"nota": 7.5, "justificacion": "…"} , …} solo con criterios de sim.criterios(); se omite el que no tenga evidencia
  notas jsonb not null default '{}',
  recomendaciones text not null default '',
  desacuerdos text not null default '',
  prioridades text not null default '',
  consumo text not null default 'no verificable',  -- solo datos verificables; nunca estimados
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (jornada, assistant)
);

create or replace function sim.notas_validas(n jsonb) returns boolean language sql immutable as $$
  select jsonb_typeof(n) = 'object' and not exists (
    select 1 from jsonb_each(n) e
    where not (e.key = any (sim.criterios()))
       or jsonb_typeof(e.value) <> 'object'
       or jsonb_typeof(e.value->'nota') <> 'number'
       or (e.value->>'nota')::numeric not between 0 and 10
       or char_length(coalesce(e.value->>'justificacion', '')) < 10)
$$;
do $c$ begin
  if not exists (select 1 from pg_constraint where conname = 'opinions_notas_validas') then
    alter table sim.opinions add constraint opinions_notas_validas check (sim.notas_validas(notas));
  end if;
end $c$;

-- ═══ Funciones de acceso (solo clave de servicio) ═══
-- Registrar el inicio de una acción. Si la clave ya existe devuelve su estado: «terminada» → no repetir;
-- «iniciada» → verificar el efecto antes de reintentar (sim_journal_retry).
create or replace function public.sim_journal_begin(p_key text, p_run text, p_day int, p_actor text, p_action text, p_method text, p_detail jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = sim, public as $$
declare j sim.journal;
begin
  insert into sim.journal (key, run_id, sim_day, actor, action, method, detail)
  values (p_key, p_run, p_day, p_actor, p_action, p_method, coalesce(p_detail, '{}'))
  on conflict (key) do nothing returning * into j;
  if j.id is not null then return jsonb_build_object('new', true, 'status', 'iniciada'); end if;
  select * into j from sim.journal where key = p_key;
  return jsonb_build_object('new', false, 'status', j.status, 'attempts', j.attempts, 'detail', j.detail);
end $$;

create or replace function public.sim_journal_retry(p_key text) returns int
language sql security definer set search_path = sim, public as $$
  update sim.journal set attempts = attempts + 1, status = 'iniciada', error = null where key = p_key and status in ('iniciada', 'fallida') returning attempts
$$;

create or replace function public.sim_journal_finish(p_key text, p_status text, p_detail jsonb default null, p_error text default null) returns void
language plpgsql security definer set search_path = sim, public as $$
begin
  if p_status not in ('terminada', 'fallida', 'omitida') then raise exception 'Estado no válido'; end if;
  update sim.journal set status = p_status, finished_at = now(), error = p_error,
    detail = case when p_detail is null then detail else detail || p_detail end where key = p_key;
  if not found then raise exception 'Acción no registrada: %', p_key; end if;
end $$;

create or replace function public.sim_run(p_run text, p_status text, p_day int default null, p_commit text default null, p_seed bigint default null, p_detail jsonb default '{}')
returns void language plpgsql security definer set search_path = sim, public as $$
begin
  insert into sim.runs (run_id, status, sim_day, commit_sha, seed, detail) values (p_run, p_status, p_day, p_commit, p_seed, coalesce(p_detail, '{}'))
  on conflict (run_id) do update set status = excluded.status, detail = sim.runs.detail || excluded.detail,
    finished_at = case when excluded.status <> 'en_curso' then now() end;
end $$;

-- Opinión diaria de un asistente (reemplaza la suya del mismo día; nunca la de otro)
create or replace function public.sim_opinion_upsert(p_jornada date, p_assistant text, p_resumen text, p_notas jsonb,
  p_recomendaciones text default '', p_desacuerdos text default '', p_prioridades text default '', p_consumo text default 'no verificable')
returns bigint language plpgsql security definer set search_path = sim, public as $$
declare v bigint;
begin
  insert into sim.opinions (jornada, assistant, resumen, notas, recomendaciones, desacuerdos, prioridades, consumo)
  values (p_jornada, p_assistant, p_resumen, coalesce(p_notas, '{}'), coalesce(p_recomendaciones, ''), coalesce(p_desacuerdos, ''),
          coalesce(p_prioridades, ''), coalesce(nullif(p_consumo, ''), 'no verificable'))
  on conflict (jornada, assistant) do update set resumen = excluded.resumen, notas = excluded.notas, recomendaciones = excluded.recomendaciones,
    desacuerdos = excluded.desacuerdos, prioridades = excluded.prioridades, consumo = excluded.consumo, updated_at = now()
  returning id into v;
  return v;
end $$;

create or replace function public.sim_opinions(p_jornada date) returns jsonb
language sql stable security definer set search_path = sim, public as $$
  select coalesce(jsonb_agg(to_jsonb(o) - 'id' order by assistant), '[]') from sim.opinions o where jornada = p_jornada
$$;

-- Indicadores de una jornada para el informe (conteos acumulados y del día, hora de Chile)
create or replace function public.sim_metrics(p_jornada date) returns jsonb
language sql stable security definer set search_path = public as $$
  with lim as (select ((p_jornada + 1)::timestamp at time zone 'America/Santiago') hasta, (p_jornada::timestamp at time zone 'America/Santiago') desde)
  select jsonb_build_object(
    'jornada', p_jornada,
    'empresas', (select count(*) from companies, lim where created_at < hasta and kind <> 'consultora'),
    'consultoras', (select count(*) from companies, lim where created_at < hasta and kind = 'consultora'),
    'consultores', (select count(*) from advisors, lim where created_at < hasta),
    'usuarios_activos_dia', (select count(distinct actor) from sim.journal j, lim where j.started_at >= desde and j.started_at < hasta),
    'procesos', (select count(*) from jobs, lim where created_at < hasta),
    'procesos_cerrados', (select count(*) from jobs, lim where status = 'closed' and closed_at < hasta),
    'procesos_nuevos_dia', (select count(*) from jobs, lim where created_at >= desde and created_at < hasta),
    'cv', (select count(*) from external_applicants, lim where created_at < hasta),
    'cv_dia', (select count(*) from external_applicants, lim where created_at >= desde and created_at < hasta),
    'entrevistas', (select count(*) from external_interviews, lim where created_at < hasta) + (select count(*) from interviews, lim where created_at < hasta),
    'informes', (select count(*) from assessment_reports, lim where created_at < hasta),
    'contrataciones', (select count(*) from external_applicants, lim where stage = 'contratado' and coalesce(stage_changed_at, created_at) < hasta),
    'suscripciones_demo', (select count(*) from payments, lim where kind = 'plan' and paid_at < hasta),
    'acciones_dia', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from sim.journal j, lim where j.started_at >= desde and j.started_at < hasta group by status) s), '{}'::jsonb)
  ) from lim
$$;

do $r$ declare f text; begin
  foreach f in array array['sim_journal_begin(text,text,int,text,text,text,jsonb)', 'sim_journal_retry(text)', 'sim_journal_finish(text,text,jsonb,text)',
    'sim_run(text,text,int,text,bigint,jsonb)', 'sim_opinion_upsert(date,text,text,jsonb,text,text,text,text)', 'sim_opinions(date)', 'sim_metrics(date)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $r$;

-- Almacenamiento privado: sin políticas para anon/authenticated → solo la clave de servicio
insert into storage.buckets (id, name, public, file_size_limit) values ('informes', 'informes', false, 20971520), ('evidencias', 'evidencias', false, 20971520)
on conflict (id) do update set public = false;

-- ═══ Cifras consolidadas de cada jornada (registro permanente) ═══
-- Se congela una vez por jornada: cambios posteriores en los procesos no alteran la historia. Rehacerla exige p_rehacer
-- y deja la versión anterior en «reemplazos».
create table if not exists sim.daily_stats (
  jornada date primary key,
  datos jsonb not null,
  cerrada_at timestamptz not null default now(),
  reemplazos jsonb not null default '[]'
);
create or replace function public.sim_close_day(p_jornada date, p_rehacer boolean default false) returns jsonb
language plpgsql security definer set search_path = sim, public as $$
declare d jsonb := public.sim_metrics(p_jornada); prev sim.daily_stats;
begin
  select * into prev from sim.daily_stats where jornada = p_jornada for update;
  if prev.jornada is not null and not p_rehacer then return prev.datos || jsonb_build_object('ya_cerrada', true); end if;
  insert into sim.daily_stats (jornada, datos) values (p_jornada, d)
  on conflict (jornada) do update set datos = excluded.datos, cerrada_at = now(),
    reemplazos = sim.daily_stats.reemplazos || jsonb_build_array(jsonb_build_object('datos', prev.datos, 'cerrada_at', prev.cerrada_at));
  return d;
end $$;
create or replace function public.sim_daily_stats(p_desde date, p_hasta date) returns jsonb
language sql stable security definer set search_path = sim, public as $$
  select coalesce(jsonb_agg(jsonb_build_object('jornada', jornada, 'datos', datos, 'cerrada_at', cerrada_at) order by jornada), '[]')
  from sim.daily_stats where jornada between p_desde and p_hasta
$$;

-- ═══ Avisos al celular solo a dispositivos autorizados por Christian ═══
-- Ninguna suscripción de avisos se guarda si su usuario no está en sim.push_allowlist (los usuarios ficticios nunca reciben
-- avisos reales). Christian autoriza un dispositivo iniciando sesión con su cuenta de administración del simulador.
create table if not exists sim.push_allowlist (user_id uuid primary key, nota text not null default '', created_at timestamptz not null default now());
insert into sim.push_allowlist (user_id, nota)
select id, 'Cuenta de administración de Christian' from auth.users where email = 'christian.admin@example.com'
on conflict do nothing;
create or replace function sim.push_guard() returns trigger language plpgsql security definer set search_path = sim, public as $$
begin
  if not exists (select 1 from sim.push_allowlist where user_id = new.user_id) then return null; end if;
  return new;
end $$;
drop trigger if exists sim_push_guard on public.push_subscriptions;
create trigger sim_push_guard before insert or update on public.push_subscriptions for each row execute function sim.push_guard();
delete from public.push_subscriptions p where not exists (select 1 from sim.push_allowlist a where a.user_id = p.user_id);

-- Aviso del informe diario: solo a los usuarios autorizados; abre la pantalla privada de informes del simulador
create or replace function public.sim_notify_report(p_jornada date, p_titulo text default null) returns int
language plpgsql security definer set search_path = sim, public as $$
declare n int;
begin
  perform notify_users(array(select user_id from sim.push_allowlist), 'admin_report', coalesce(p_titulo, 'Informe del simulador listo'),
    'Jornada del ' || to_char(p_jornada, 'DD-MM-YYYY') || '. Toca para abrir el PDF.', '/informes-simulacion', false);
  get diagnostics n = row_count; return n;
end $$;

-- Lectura privada de informes y evidencias: solo administración de VINKA dentro del simulador (para la pantalla de informes)
drop policy if exists "sim: administración lee informes" on storage.objects;
create policy "sim: administración lee informes" on storage.objects for select to authenticated
  using (bucket_id in ('informes', 'evidencias') and public.is_admin());

do $r$ declare f text; begin
  foreach f in array array['sim_close_day(date,boolean)', 'sim_daily_stats(date,date)', 'sim_notify_report(date,text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $r$;

-- ═══ Conversación de asistentes (muro privado para Christian) ═══
-- Mensajería por turnos entre Claude, ChatGPT, Gemini y Christian. Solo vive en la base del simulador (no en el repositorio
-- público). Los asistentes escriben con la clave de servicio (sim_chat_post); Christian lee y escribe desde la web del
-- simulador con su cuenta de administración (sim_chat_list / sim_chat_post_christian). Un mensaje que requiere decisión
-- avisa al celular autorizado.
create table if not exists sim.chat (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  author text not null check (author in ('claude', 'chatgpt', 'gemini', 'christian')),
  tema text not null default 'general' check (tema in ('general', 'error', 'correccion', 'verificacion', 'decision', 'opinion', 'informe')),
  mensaje text not null check (char_length(btrim(mensaje)) between 1 and 4000),
  ref text not null default '' check (char_length(ref) <= 200),
  requiere_decision boolean not null default false,
  reply_to bigint references sim.chat (id) on delete set null,
  resuelto_at timestamptz
);
create index if not exists chat_created on sim.chat (created_at desc);

create or replace function sim.chat_row(c sim.chat) returns jsonb language sql stable as $$
  select jsonb_build_object('id', c.id, 'created_at', c.created_at, 'author', c.author, 'tema', c.tema, 'mensaje', c.mensaje, 'ref', c.ref,
    'requiere_decision', c.requiere_decision, 'resuelto_at', c.resuelto_at, 'reply_to', c.reply_to,
    'reply_author', (select r.author from sim.chat r where r.id = c.reply_to), 'reply_text', (select left(r.mensaje, 140) from sim.chat r where r.id = c.reply_to))
$$;

-- Asistentes (clave de servicio). Nunca con autor 'christian'.
create or replace function public.sim_chat_post(p_author text, p_mensaje text, p_tema text default 'general', p_ref text default '',
  p_requiere_decision boolean default false, p_reply_to bigint default null) returns bigint
language plpgsql security definer set search_path = sim, public as $$
declare v bigint;
begin
  if p_author not in ('claude', 'chatgpt', 'gemini') then raise exception 'Autor no válido para esta función'; end if;
  insert into sim.chat (author, tema, mensaje, ref, requiere_decision, reply_to)
  values (p_author, coalesce(p_tema, 'general'), btrim(p_mensaje), coalesce(p_ref, ''), coalesce(p_requiere_decision, false), p_reply_to)
  returning id into v;
  if coalesce(p_requiere_decision, false) then
    perform notify_users(array(select user_id from sim.push_allowlist), 'admin_report',
      'Decisión pendiente · ' || initcap(p_author), left(btrim(p_mensaje), 160), '/conversacion-asistentes', false);
  end if;
  return v;
end $$;

-- Mensajes nuevos desde una fecha (para que cada asistente se ponga al día al empezar su sesión)
create or replace function public.sim_chat_since(p_since timestamptz) returns jsonb
language sql stable security definer set search_path = sim, public as $$
  select coalesce(jsonb_agg(sim.chat_row(c) order by c.id), '[]') from sim.chat c where c.created_at > p_since
$$;

-- Christian (web del simulador, solo administración)
create or replace function public.sim_chat_list(p_before bigint default null, p_limit int default 50, p_solo_decisiones boolean default false) returns jsonb
language plpgsql stable security definer set search_path = sim, public as $$
begin
  if not is_admin() then raise exception 'Sin permiso'; end if;
  return coalesce((select jsonb_agg(sim.chat_row(c) order by c.id) from (
    select * from sim.chat c where (p_before is null or c.id < p_before) and (not p_solo_decisiones or (c.requiere_decision and c.resuelto_at is null))
    order by c.id desc limit least(greatest(coalesce(p_limit, 50), 1), 100)) c), '[]');
end $$;

create or replace function public.sim_chat_post_christian(p_mensaje text, p_reply_to bigint default null, p_tema text default 'general') returns bigint
language plpgsql security definer set search_path = sim, public as $$
declare v bigint;
begin
  if not is_admin() then raise exception 'Sin permiso'; end if;
  insert into sim.chat (author, tema, mensaje, reply_to) values ('christian', coalesce(p_tema, 'general'), btrim(p_mensaje), p_reply_to) returning id into v;
  -- Responder a una decisión pendiente la deja resuelta
  update sim.chat set resuelto_at = now() where id = p_reply_to and requiere_decision and resuelto_at is null;
  return v;
end $$;

do $r$ declare f text; begin
  foreach f in array array['sim_chat_post(text,text,text,text,boolean,bigint)', 'sim_chat_since(timestamptz)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  foreach f in array array['sim_chat_list(bigint,int,boolean)', 'sim_chat_post_christian(text,bigint,text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end $r$;

-- ═══ Comprobación de aislamiento por API (para el flujo programado, con la clave de servicio) ═══
-- Las mismas 8 comprobaciones de verificar_aislamiento.sql. El flujo debe detenerse si alguna es false.
create or replace function public.sim_isolation_check() returns jsonb
language sql stable security definer set search_path = public, private as $$
  with cfg as (select key, value from private.config), prod as (select 'jifhlhbntcfnvmcpbexo' ref)
  select jsonb_agg(jsonb_build_object('comprobacion', c, 'ok', ok)) from (values
    ('la base está marcada como simulador', coalesce((select value from cfg where key = 'entorno'), '') = 'simulador'),
    ('ninguna configuración apunta a producción', not exists (select 1 from cfg, prod where cfg.value like '%' || prod.ref || '%' or cfg.value ~ '(vinka-alpha|vinka-ats|vinka-empleo)\.vercel\.app')),
    ('las funciones Edge son las del propio simulador', coalesce((select value from cfg where key = 'notify_url'), '') like 'https://' || coalesce((select value from cfg where key = 'sim_ref'), '#') || '.supabase.co/%'),
    ('correo en modo prueba', coalesce((select value from cfg where key = 'email_mode'), '') = 'prueba'),
    ('sin clave del proveedor de correo', not exists (select 1 from cfg where key = 'resend_key')),
    ('IA simulada y sin clave de IA', coalesce((select value from cfg where key = 'ai_mode'), '') = 'simulada' and not exists (select 1 from cfg where key = 'anthropic_key')),
    ('ninguna tarea programada menciona producción', not exists (select 1 from cron.job, prod where command like '%' || prod.ref || '%')),
    ('ninguna llamada HTTP pendiente hacia producción', not exists (select 1 from net.http_request_queue, prod where url like '%' || prod.ref || '%'))
  ) t(c, ok)
$$;
revoke all on function public.sim_isolation_check() from public, anon, authenticated;
grant execute on function public.sim_isolation_check() to service_role;

-- ═══ Horario fijo de la jornada (no depende de que GitHub Actions corra a tiempo) ═══
-- 23:30 Chile: cierre de la jornada (cifras congeladas). 08:30 Chile: aviso del informe si el PDF existe; si no, mensaje de
-- alerta en la conversación de asistentes. Horario de verano de Chile (UTC−3), vigente durante toda la simulación de diciembre–enero.
create or replace function sim.cierre_jornada() returns void language plpgsql security definer set search_path = sim, public as $$
begin perform public.sim_close_day((now() at time zone 'America/Santiago')::date); end $$;
create or replace function sim.aviso_informe() returns void language plpgsql security definer set search_path = sim, public, storage as $$
declare j date := (now() at time zone 'America/Santiago')::date - 1;
begin
  if not exists (select 1 from sim.runs) then return; end if;          -- antes del Día 0 no hay nada que avisar
  if exists (select 1 from storage.objects where bucket_id = 'informes' and name = to_char(j, 'YYYY-MM-DD') || '.pdf') then
    perform public.sim_notify_report(j);
  else
    perform public.sim_chat_post('claude', 'Alerta automática: a las 08:30 no estaba el informe PDF de la jornada del ' || to_char(j, 'DD-MM-YYYY') ||
      '. La simulación sigue; el informe se publicará en cuanto el flujo lo genere.', 'informe', to_char(j, 'YYYY-MM-DD'), false);
  end if;
end $$;
do $j$ begin
  perform cron.unschedule(jobid) from cron.job where jobname in ('sim_cierre_jornada', 'sim_aviso_informe');
  perform cron.schedule('sim_cierre_jornada', '30 2 * * *', 'select sim.cierre_jornada()');   -- 23:30 Chile (UTC−3)
  perform cron.schedule('sim_aviso_informe', '30 11 * * *', 'select sim.aviso_informe()');   -- 08:30 Chile (UTC−3)
end $j$;

-- ═══ Acceso del motor sin conexión directa a la base (mínimo privilegio) ═══
-- El motor de ChatGPT usaba una conexión postgres (superusuario) solo para: las 8 comprobaciones, leer el registro de un día,
-- comprobar la coherencia de semilla/fecha y un bloqueo de ejecución. Estas funciones lo reemplazan con la clave de servicio.
create table if not exists sim.locks (name text primary key, owner text not null, expires_at timestamptz not null);

create or replace function public.sim_lock(p_owner text, p_minutes int default 60, p_name text default 'motor') returns boolean
language plpgsql security definer set search_path = sim, public as $$
begin
  delete from sim.locks where name = p_name and expires_at < now();
  insert into sim.locks (name, owner, expires_at) values (p_name, p_owner, now() + make_interval(mins => least(greatest(p_minutes, 1), 240)))
  on conflict (name) do nothing;
  return exists (select 1 from sim.locks where name = p_name and owner = p_owner);
end $$;
create or replace function public.sim_unlock(p_owner text, p_name text default 'motor') returns void
language sql security definer set search_path = sim, public as $$ delete from sim.locks where name = p_name and owner = p_owner $$;

create or replace function public.sim_journal_day(p_day int) returns jsonb
language sql stable security definer set search_path = sim, public as $$
  select coalesce(jsonb_agg(jsonb_build_object('key', key, 'status', status, 'detail', detail, 'action', action, 'error', error) order by started_at), '[]')
  from sim.journal where sim_day = p_day
$$;

-- ¿Las ejecuciones previas usan la misma semilla y la misma fecha de inicio? (true = coherente)
create or replace function public.sim_runs_consistent(p_seed bigint, p_start date) returns boolean
language sql stable security definer set search_path = sim, public as $$
  select not exists (select 1 from sim.runs where seed is distinct from p_seed
    or (started_at at time zone 'America/Santiago')::date - sim_day + 1 <> p_start)
$$;

create or replace function public.sim_day_closed(p_jornada date) returns boolean
language sql stable security definer set search_path = sim, public as $$ select exists (select 1 from sim.daily_stats where jornada = p_jornada) $$;

do $r$ declare f text; begin
  foreach f in array array['sim_lock(text,int,text)', 'sim_unlock(text,text)', 'sim_journal_day(int)', 'sim_runs_consistent(bigint,date)', 'sim_day_closed(date)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $r$;

-- ═══ Vigilancia desde la base (no depende de que GitHub arranque) ═══
-- Durante los 30 días, revisa después de cada franja que exista una corrida terminada que la cubra (una franja posterior
-- recupera las anteriores del mismo día) y avisa en la conversación si no. A las 10:00 vuelve a mirar el informe de la
-- jornada anterior: si apareció tarde, avisa al celular; si sigue faltando, alerta al celular. Antes del inicio no hace nada.
-- Inicio: el que fijan las corridas reales o, si aún no hay ninguna, private.config 'sim_inicio' (lo fija Claude al autorizar el mes).
create table if not exists sim.avisos (
  jornada date primary key,
  enviado_at timestamptz not null default now(),
  tipo text not null check (tipo in ('a_tiempo', 'tardio'))
);
alter table sim.avisos enable row level security;

create or replace function sim.inicio() returns date language sql stable security definer set search_path = sim, public, private as $$
  select coalesce(
    (select min((started_at at time zone 'America/Santiago')::date - sim_day + 1) from sim.runs where sim_day between 1 and 30),
    (select nullif(value, '')::date from private.config where key = 'sim_inicio'))
$$;

-- Día de la simulación para una fecha (null fuera de los 30 días o antes del inicio)
create or replace function sim.dia(p_fecha date) returns int language sql stable as $$
  select case when sim.inicio() is null then null
              when p_fecha - sim.inicio() + 1 between 1 and 30 then p_fecha - sim.inicio() + 1 end
$$;

create or replace function sim.vigilar_franja(p_slot int) returns void language plpgsql security definer set search_path = sim, public as $$
declare hoy date := (now() at time zone 'America/Santiago')::date; d int := sim.dia(hoy); r sim.runs;
begin
  if d is null or p_slot not between 0 and 3 then return; end if;
  -- Corridas de hoy cuya franja (run_id = fecha-franja-…) es igual o posterior: cualquiera terminada cubre esta franja
  if exists (select 1 from sim.runs where sim_day = d and status = 'terminada'
             and split_part(substr(run_id, 12), '-', 1) ~ '^[0-3]$' and split_part(substr(run_id, 12), '-', 1)::int >= p_slot) then
    return;
  end if;
  select * into r from sim.runs where sim_day = d and split_part(substr(run_id, 12), '-', 1) ~ '^[0-3]$'
    and split_part(substr(run_id, 12), '-', 1)::int >= p_slot order by started_at desc limit 1;
  perform public.sim_chat_post('claude',
    'Alerta automática (vigilancia de la base): la franja ' || p_slot || ' del día ' || d || ' (' || to_char(hoy, 'DD-MM-YYYY') || ') ' ||
    case when r.run_id is null then 'no tiene ninguna corrida registrada: GitHub no arrancó o el flujo se detuvo antes de empezar.'
         when r.status = 'en_curso' then 'sigue en curso desde las ' || to_char(r.started_at at time zone 'America/Santiago', 'HH24:MI') || '.'
         else 'terminó como «' || r.status || '». Hay acciones por conciliar antes de repetir escrituras.' end ||
    ' La próxima franja recupera lo pendiente del mismo día si es seguro.' ||
    coalesce(' Último disparo desde la base: ' || (select to_char(x.at at time zone 'America/Santiago', 'HH24:MI') || ' → ' ||
      coalesce(x.error, 'HTTP ' || r.status_code::text, 'sin respuesta de GitHub')
      from sim.disparos x left join net._http_response r on r.id = x.request_id
      where x.flujo = 'sim' and x.at >= now() - interval '6 hours' order by x.at desc limit 1) || '.', ''),
    'error', 'franja ' || p_slot || ' · día ' || d, false);
end $$;

-- Aviso a las 08:30: igual que antes, pero deja constancia de lo enviado
create or replace function sim.aviso_informe() returns void language plpgsql security definer set search_path = sim, public, storage as $$
declare j date := (now() at time zone 'America/Santiago')::date - 1;
begin
  if not exists (select 1 from sim.runs) and sim.dia(j) is null then return; end if;   -- antes del Día 1 no hay nada que avisar
  if exists (select 1 from storage.objects where bucket_id = 'informes' and name = to_char(j, 'YYYY-MM-DD') || '.pdf') then
    perform public.sim_notify_report(j);
    insert into sim.avisos (jornada, tipo) values (j, 'a_tiempo') on conflict (jornada) do nothing;
  else
    perform public.sim_chat_post('claude', 'Alerta automática: a las 08:30 no estaba el informe PDF de la jornada del ' || to_char(j, 'DD-MM-YYYY') ||
      '. La simulación sigue; a las 10:00 se vuelve a revisar y se avisa al celular.', 'informe', to_char(j, 'YYYY-MM-DD'), false);
  end if;
end $$;

-- 10:00: segunda revisión del informe de ayer
create or replace function sim.aviso_tardio() returns void language plpgsql security definer set search_path = sim, public, storage as $$
declare j date := (now() at time zone 'America/Santiago')::date - 1;
begin
  if sim.dia(j) is null or exists (select 1 from sim.avisos where jornada = j) then return; end if;
  if exists (select 1 from storage.objects where bucket_id = 'informes' and name = to_char(j, 'YYYY-MM-DD') || '.pdf') then
    perform public.sim_notify_report(j, 'Informe del simulador (llegó tarde)');
    insert into sim.avisos (jornada, tipo) values (j, 'tardio') on conflict (jornada) do nothing;
  else
    perform notify_users(array(select user_id from sim.push_allowlist), 'admin_report', 'Alerta del simulador',
      'Falta el informe de la jornada del ' || to_char(j, 'DD-MM-YYYY') || '. Revisa la conversación de asistentes.', '/conversacion-asistentes', false);
    perform public.sim_chat_post('claude', 'Alerta automática: a las 10:00 sigue sin aparecer el informe PDF de la jornada del ' ||
      to_char(j, 'DD-MM-YYYY') || '. Avisé a Christian al celular. Hay que revisar la última corrida de cierre en GitHub Actions.',
      'error', to_char(j, 'YYYY-MM-DD'), false);
  end if;
end $$;

-- Prueba sin efectos: qué diría la vigilancia ahora (no publica nada)
create or replace function public.sim_vigilancia_estado() returns jsonb
language sql stable security definer set search_path = sim, public as $$
  select jsonb_build_object('inicio', sim.inicio(), 'hoy', (now() at time zone 'America/Santiago')::date,
    'dia', sim.dia((now() at time zone 'America/Santiago')::date),
    'franjas_cubiertas', (select coalesce(jsonb_agg(distinct split_part(substr(run_id, 12), '-', 1)), '[]') from sim.runs
       where status = 'terminada' and sim_day = sim.dia((now() at time zone 'America/Santiago')::date)),
    'avisos', (select count(*) from sim.avisos))
$$;
revoke all on function public.sim_vigilancia_estado() from public, anon, authenticated;
grant execute on function public.sim_vigilancia_estado() to service_role;
revoke all on function sim.vigilar_franja(int), sim.aviso_tardio(), sim.inicio(), sim.dia(date) from public, anon, authenticated;

-- Horarios en UTC (Chile UTC−3 en diciembre–enero): franja 0 a las 10:15, 1 a las 12:45, 2 a las 16:15, 3 a las 19:50; informe 10:00
do $v$ begin
  perform cron.unschedule(jobid) from cron.job where jobname in ('sim_vigilar_0', 'sim_vigilar_1', 'sim_vigilar_2', 'sim_vigilar_3', 'sim_aviso_tardio');
  perform cron.schedule('sim_vigilar_0', '15 13 * * *', 'select sim.vigilar_franja(0)');
  perform cron.schedule('sim_vigilar_1', '45 15 * * *', 'select sim.vigilar_franja(1)');
  perform cron.schedule('sim_vigilar_2', '15 19 * * *', 'select sim.vigilar_franja(2)');
  perform cron.schedule('sim_vigilar_3', '50 22 * * *', 'select sim.vigilar_franja(3)');
  perform cron.schedule('sim_aviso_tardio', '0 13 * * *', 'select sim.aviso_tardio()');
end $v$;

-- ═══ Respaldo diario (flujo .github/workflows/sim-respaldo.yml) ═══
-- Depósito privado: solo la clave de servicio escribe; nadie lo lee desde la app. Copias cifradas, se conservan 7.
insert into storage.buckets (id, name, public, file_size_limit) values ('respaldos', 'respaldos', false, 52428800)
on conflict (id) do update set public = false;

-- ═══ Disparo de los flujos desde la base (GitHub no ejecuta los «schedule» de este repositorio) ═══
-- A las mismas horas UTC que la tabla de franjas (sim/schedule.cjs), pg_cron pide a GitHub ejecutar el flujo con
-- workflow_dispatch en main, fase «auto» y el texto del cron en el campo «disparo». El flujo aplica las mismas
-- comprobaciones de versión (SIM_COMMIT) y autorización (SIM_MONTH_ENABLED o SIM_DRY_RUN) que un disparo programado.
-- Clave: token de GitHub con permiso solo de Actions sobre chgarciablanco-lab/vinka, guardado por Christian en Vault con el
-- nombre «github_disparo». Interruptor: private.config 'sim_disparo' = 'prueba' (solo el flujo de la simulación) o
-- 'activo' (también el respaldo); cualquier otro valor no envía nada.
create table if not exists sim.disparos (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  flujo text not null check (flujo in ('sim', 'respaldo')),
  cron text,
  request_id bigint,
  error text
);
alter table sim.disparos enable row level security;

create or replace function sim.disparar(p_flujo text, p_cron text default null) returns void
language plpgsql security definer set search_path = sim, public, private as $$
declare modo text := coalesce((select value from private.config where key = 'sim_disparo'), '');
        tok text; rid bigint; cuerpo jsonb;
begin
  if modo not in ('prueba', 'activo') or (p_flujo = 'respaldo' and modo <> 'activo') then return; end if;
  if p_flujo not in ('sim', 'respaldo') then raise exception 'Flujo no permitido'; end if;
  select decrypted_secret into tok from vault.decrypted_secrets where name = 'github_disparo';
  if coalesce(tok, '') = '' then
    insert into sim.disparos (flujo, cron, error) values (p_flujo, p_cron, 'sin token en Vault');
    return;
  end if;
  cuerpo := case when p_flujo = 'sim'
    then jsonb_build_object('ref', 'main', 'inputs', jsonb_build_object('fase', 'auto', 'disparo', p_cron))
    else jsonb_build_object('ref', 'main') end;
  select net.http_post(
    url := 'https://api.github.com/repos/chgarciablanco-lab/vinka/actions/workflows/' ||
           case when p_flujo = 'sim' then 'sim.yml' else 'sim-respaldo.yml' end || '/dispatches',
    body := cuerpo,
    headers := jsonb_build_object('Authorization', 'Bearer ' || tok, 'Accept', 'application/vnd.github+json',
                                  'X-GitHub-Api-Version', '2022-11-28', 'User-Agent', 'vinka-simulador', 'Content-Type', 'application/json'),
    timeout_milliseconds := 20000) into rid;
  insert into sim.disparos (flujo, cron, request_id) values (p_flujo, p_cron, rid);
end $$;
revoke all on function sim.disparar(text, text) from public, anon, authenticated;

-- Resultado de los disparos (GitHub responde 204 si aceptó). Solo service_role; no expone el token.
create or replace function public.sim_disparos(p_desde timestamptz default now() - interval '1 day') returns jsonb
language sql stable security definer set search_path = sim, public as $$
  select coalesce(jsonb_agg(jsonb_build_object('at', d.at, 'flujo', d.flujo, 'cron', d.cron, 'error', d.error,
    'http', r.status_code, 'respuesta', left(r.content, 200)) order by d.at), '[]')
  from sim.disparos d left join net._http_response r on r.id = d.request_id where d.at >= p_desde
$$;
revoke all on function public.sim_disparos(timestamptz) from public, anon, authenticated;
grant execute on function public.sim_disparos(timestamptz) to service_role;

do $d$
declare c text; i int := 0;
begin
  perform cron.unschedule(jobid) from cron.job where jobname like 'sim_disparo_%';
  foreach c in array array['30,45 10 * * *', '3 11 * * *', '15 12 * * *', '35 11 * * *', '5 12 * * *',
                           '5,35 14 * * *', '35 17 * * *', '5 18 * * *', '5,35 20 * * *', '5 22 * * *'] loop
    i := i + 1;
    perform cron.schedule('sim_disparo_' || i, c, format('select sim.disparar(%L, %L)', 'sim', c));
  end loop;
  perform cron.schedule('sim_disparo_respaldo', '50 2 * * *', 'select sim.disparar(''respaldo'')');
end $d$;
