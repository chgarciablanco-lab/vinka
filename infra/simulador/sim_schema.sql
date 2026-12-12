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
               'experiencia_consultor', 'rendimiento', 'estabilidad', 'calidad_informes', 'potencial_comercial', 'evaluacion_general']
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
    'acciones_dia', (select jsonb_object_agg(status, n) from (select status, count(*) n from sim.journal j, lim where j.started_at >= desde and j.started_at < hasta group by status) s)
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
