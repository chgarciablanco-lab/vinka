-- «Tu proceso»: página para postulantes SIN cuenta. Con su enlace personal ven en qué etapa va su postulación, su entrevista
-- y su carta oferta pendientes, y el resultado cuando termina (si la empresa la descarta, se le dice con respeto: opción A).
-- Solo agrega: una columna con el enlace secreto de cada postulante externo, una columna para el segundo enlace de los
-- correos simulados y un trigger que lo completa. No modifica funciones existentes ni datos (salvo asignar el enlace nuevo).

-- 1) Enlace secreto de cada postulante externo (los existentes reciben uno automáticamente)
alter table public.external_applicants add column status_token uuid not null default gen_random_uuid();
create unique index external_applicants_status_token on public.external_applicants (status_token);

-- 2) Los correos de entrevista y carta oferta suman «Ver todo mi proceso»
alter table public.email_outbox add column extra_link_path text not null default '';

create or replace function public.email_outbox_status_link() returns trigger
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if new.kind like 'ext_interview%' then
    select e.status_token into v from external_interviews i join external_applicants e on e.id = i.external_id where i.id = new.related_id;
  elsif new.kind like 'ext_offer%' then
    select e.status_token into v from external_offers o join external_applicants e on e.id = o.external_id where o.id = new.related_id;
  end if;
  if v is not null and new.extra_link_path = '' then new.extra_link_path := '/proceso/' || v; end if;
  return new;
end $$;
revoke all on function public.email_outbox_status_link() from public, anon, authenticated;
create trigger email_outbox_status_link before insert on public.email_outbox for each row execute function public.email_outbox_status_link();

-- 3) La página pública: solo con el enlace exacto. Datos mínimos: nombre de pila, empresa, cargo, etapa y lo pendiente.
--    Nunca evaluaciones, notas, etiquetas, fuente, correo/teléfono, ni cartas esperando aprobación interna.
create or replace function public.public_ext_status(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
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
    'interview', case when i.id is null then null else jsonb_build_object('status', i.status, 'starts_at', i.starts_at, 'ends_at', i.ends_at,
      'mode', i.mode, 'address', i.address, 'comuna', i.comuna, 'path', '/entrevista/' || i.token) end,
    'offer', case when o.id is null then null else jsonb_build_object('status', o_status, 'position', o.position, 'expires_on', o.expires_on,
      'path', '/oferta/' || o.token) end);
end $$;
revoke all on function public.public_ext_status(uuid) from public;
grant execute on function public.public_ext_status(uuid) to anon, authenticated;

-- 4) Desde la página de entrevista o de carta, el enlace a «todo mi proceso» (solo con el enlace de esa entrevista o carta)
create or replace function public.public_ext_status_path(p_kind text, p_token uuid) returns text
language sql stable security definer set search_path = public as $$
  select '/proceso/' || e.status_token from external_applicants e
  where e.id = case p_kind
    when 'entrevista' then (select external_id from external_interviews where token = p_token)
    when 'oferta' then (select external_id from external_offers where token = p_token and status <> 'por_aprobar') end
$$;
revoke all on function public.public_ext_status_path(text, uuid) from public;
grant execute on function public.public_ext_status_path(text, uuid) to anon, authenticated;

-- 5) La empresa cambia el enlace si se compartió por error: el anterior deja de funcionar
create or replace function public.ext_status_rotate(p_external uuid) returns text
language plpgsql security definer set search_path = public as $$
declare e external_applicants; v uuid;
begin
  select * into e from external_applicants where id = p_external;
  if e.id is null or not can_manage(e.company_id) then raise exception 'No tienes permiso para cambiar este enlace'; end if;
  update external_applicants set status_token = gen_random_uuid() where id = e.id returning status_token into v;
  return '/proceso/' || v;
end $$;
revoke all on function public.ext_status_rotate(uuid) from public, anon;
grant execute on function public.ext_status_rotate(uuid) to authenticated;
