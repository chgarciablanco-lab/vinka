-- Imitación mínima de lo que Supabase trae de fábrica, solo para la base AISLADA de pruebas.
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin noinherit bypassrls; end if;
  if not exists (select 1 from pg_roles where rolname='authenticator') then create role authenticator login noinherit; end if;
  if not exists (select 1 from pg_roles where rolname='supabase_admin') then create role supabase_admin; end if;
end $$;
grant anon, authenticated, service_role to authenticator;
grant anon, authenticated, service_role to postgres;
create schema if not exists extensions; create schema if not exists auth; create schema if not exists storage;
create schema if not exists net; create schema if not exists cron; create schema if not exists supabase_migrations;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists "uuid-ossp" with schema extensions;
do $$ begin execute format('alter database %I set search_path to "$user", public, extensions', current_database()); end $$;
grant usage on schema public, extensions, auth, storage to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
create table auth.users (instance_id uuid, id uuid primary key, aud text, role text, email text, encrypted_password text, email_confirmed_at timestamptz,
  invited_at timestamptz, confirmation_token text, recovery_sent_at timestamptz, last_sign_in_at timestamptz, raw_app_meta_data jsonb default '{}', raw_user_meta_data jsonb default '{}',
  is_super_admin boolean, created_at timestamptz default now(), updated_at timestamptz default now(), phone text, phone_confirmed_at timestamptz, banned_until timestamptz,
  deleted_at timestamptz, is_anonymous boolean default false, is_sso_user boolean default false);
create table auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade, provider text, identity_data jsonb, provider_id text, created_at timestamptz default now(), updated_at timestamptz default now(), last_sign_in_at timestamptz, email text);
create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade, created_at timestamptz default now(), updated_at timestamptz);
create table auth.refresh_tokens (id bigserial primary key, user_id varchar, session_id uuid, token varchar, revoked boolean, created_at timestamptz default now(), updated_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(coalesce(current_setting('request.jwt.claim.sub', true), current_setting('request.jwt.claims', true)::jsonb->>'sub'), '')::uuid $$;
create function auth.role() returns text language sql stable as $$ select nullif(coalesce(current_setting('request.jwt.claim.role', true), current_setting('request.jwt.claims', true)::jsonb->>'role'), '')::text $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
grant execute on all functions in schema auth to anon, authenticated, service_role;
create table storage.buckets (id text primary key, name text not null, owner uuid, public boolean default false, file_size_limit bigint, allowed_mime_types text[], avif_autodetection boolean default false, created_at timestamptz default now(), updated_at timestamptz default now());
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner uuid, owner_id text, metadata jsonb, path_tokens text[], version text, user_metadata jsonb, created_at timestamptz default now(), updated_at timestamptz default now(), last_accessed_at timestamptz default now());
alter table storage.objects enable row level security;
grant all on storage.objects, storage.buckets to anon, authenticated, service_role;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
create function storage.filename(name text) returns text language sql immutable as $$ select (string_to_array(name, '/'))[array_length(string_to_array(name, '/'), 1)] $$;
create function storage.extension(name text) returns text language sql immutable as $$ select reverse(split_part(reverse(name), '.', 1)) $$;
grant execute on all functions in schema storage to anon, authenticated, service_role;
-- pg_net: guarda la llamada en una cola local, nunca sale a internet
create table net.http_request_queue (id bigserial primary key, method text, url text, headers jsonb, body jsonb, created_at timestamptz default now());
create table net._http_response (id bigint, status_code int, content text, headers jsonb, created timestamptz default now());
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000) returns bigint language sql as $$ insert into net.http_request_queue (method, url, headers, body) values ('POST', url, headers, body) returning id $$;
create function net.http_get(url text, params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000) returns bigint language sql as $$ insert into net.http_request_queue (method, url, headers) values ('GET', url, headers) returning id $$;
-- pg_cron: registra los trabajos, no los ejecuta
create table cron.job (jobid bigserial primary key, schedule text, command text, jobname text unique, active boolean default true);
create table cron.job_run_details (runid bigserial, jobid bigint, status text, start_time timestamptz);
create function cron.schedule(job_name text, schedule text, command text) returns bigint language plpgsql as $$ declare i bigint; begin
  insert into cron.job (jobname, schedule, command) values (job_name, schedule, command) on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid into i; return i; end $$;
create function cron.unschedule(job_id bigint) returns boolean language sql as $$ delete from cron.job where jobid = job_id returning true $$;
create function cron.unschedule(job_name text) returns boolean language sql as $$ delete from cron.job where jobname = job_name returning true $$;
create publication supabase_realtime;
create table supabase_migrations.schema_migrations (version text primary key, name text);
-- Marcadores de datos de demostración (en producción existen; aquí vacíos)
create schema if not exists seed;
create table if not exists seed.companies (id uuid primary key);
create table if not exists seed.users (id uuid primary key, kind text);
create table if not exists seed.promotions (id uuid primary key);
create table if not exists seed.advisors (user_id uuid primary key);
create table if not exists seed.advisory (request_id uuid primary key);
