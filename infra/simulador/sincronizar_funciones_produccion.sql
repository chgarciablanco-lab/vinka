-- Definiciones vigentes en producción de 9 funciones que difieren de lo que reconstruyen las migraciones del repositorio
-- (diferencia detectada el 12-12-2026 comparando huellas md5 de pg_get_functiondef entre producción y vinka-simulator).
-- Copiadas tal cual desde producción (solo estructura, ningún dato). Se aplican en el simulador después de las migraciones.
-- Pendiente: incorporarlas al repositorio como migración para que supabase/migrations vuelva a reconstruir producción exacta.

CREATE OR REPLACE FUNCTION public.admin_assign_request(p_id uuid, p_advisor uuid, p_exception text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r service_requests; v_reason text; v_consent boolean; v_exc text := nullif(btrim(coalesce(p_exception, '')), '');
begin
  if not is_admin() then raise exception 'Solo administración de VINKA'; end if;
  select * into r from service_requests where id = p_id for update;
  if r.id is null then raise exception 'Solicitud no encontrada'; end if;
  if r.status not in ('solicitada', 'pago_pendiente', 'en_curso', 'entregada') then raise exception 'Esta asesoría ya terminó'; end if;
  if p_advisor is not null then
    perform 1 from advisor_profiles where user_id = p_advisor for update;
    if p_advisor is not distinct from r.assigned_to then return; end if;
    v_reason := advisor_unavailable_reason(p_advisor, r.service_id);
    v_consent := r.choice = 'vinka' or p_advisor = r.preferred_advisor;
    if (v_reason is not null or not v_consent) then
      if v_exc is null then
        raise exception '%', case when not v_consent then 'El postulante eligió a otra persona. Propónle este reemplazo para que lo acepte, o asígnalo como excepción con un motivo.'
          else 'No se puede asignar: ' || v_reason || '. Elige a otra persona, propón un reemplazo o asígnalo como excepción con un motivo.' end;
      end if;
      if char_length(v_exc) < 20 then raise exception 'Para asignar como excepción, explica el motivo (al menos 20 caracteres). Queda registrado y el postulante lo verá.'; end if;
      if not exists (select 1 from advisors where user_id = p_advisor and active) then
        raise exception 'No se puede asignar a una cuenta inactiva, ni como excepción'; end if;
    else
      v_exc := null;
    end if;
  else
    v_exc := null;
    if r.status in ('en_curso', 'entregada') then raise exception 'Una asesoría en curso no puede quedar sin asesor/a. Asigna a otra persona.'; end if;
  end if;
  perform service_do_assign(p_id, p_advisor, v_exc, 'admin');
end $function$
;

CREATE OR REPLACE FUNCTION public.admin_create_advisor_workspace(p_advisor uuid, p_rut text DEFAULT NULL::text, p_legal_name text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_id uuid; v_name text; v_rut text := coalesce(nullif(trim(p_rut), ''), '77.854.185-8');
begin
  if not is_admin_total() then raise exception 'Solo un administrador total de VINKA puede hacer esto'; end if;
  if not exists (select 1 from advisors where user_id = p_advisor) then raise exception 'Esa cuenta no es de asesor'; end if;
  if exists (select 1 from company_members where user_id = p_advisor) then raise exception 'Este asesor ya tiene su espacio de reclutamiento'; end if;
  if not rut_valid(v_rut) then raise exception 'RUT no válido (ej.: 76.123.456-7)'; end if;
  select trim(first_name || ' ' || last_name) into v_name from profiles where id = p_advisor;
  perform set_config('vinka.company_admin', '1', true);
  insert into companies (owner_id, kind, display_name, legal_name, rut, sector, verification_status, rut_dup_ok, description)
  values (p_advisor, 'consultora', left(coalesce(v_name, 'Asesor') || ' · Reclutamiento', 120),
          left(coalesce(nullif(trim(p_legal_name), ''), 'VINKA Plataforma Laboral SpA'), 160), v_rut,
          'Reclutamiento y selección', 'verified', true, 'Espacio de reclutamiento de un asesor de VINKA.')
  returning id into v_id;
  perform set_config('vinka.company_admin', '', true);
  update subscriptions set plan_id = 'asesor', status = 'active', trial_ends_at = null, current_period_end = null,
         note = 'Espacio de reclutamiento de asesor (sin cobro)', updated_at = now(), updated_by = auth.uid()
   where company_id = v_id;
  insert into audit_logs (actor_id, action, entity, entity_id, detail)
  values (auth.uid(), 'advisor_workspace_created', 'company', v_id, jsonb_build_object('advisor', p_advisor, 'rut', v_rut));
  perform notify_users(array[p_advisor], 'company_verified', 'Tu espacio de reclutamiento está listo',
    'Ahora puedes agregar clientes, publicar vacantes y gestionar procesos desde «Reclutamiento».', '/', true);
  return v_id;
end $function$
;

CREATE OR REPLACE FUNCTION public.advisor_directory(p_service text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not (is_admin() or exists (select 1 from profiles where id = auth.uid() and role in ('candidate', 'advisor'))) then
    raise exception 'El directorio de asesores es para postulantes'; end if;
  return coalesce((select jsonb_agg(advisor_card(ap.user_id) order by advisor_available(ap.user_id, p_service) desc, md5(ap.user_id::text || coalesce(auth.uid()::text, '')))
    from advisor_profiles ap join advisors a on a.user_id = ap.user_id
    where a.active and ap.pub is not null and not ap.hidden and (p_service is null or ap.pub->'services' ? p_service)), '[]'::jsonb);
end $function$
;

CREATE OR REPLACE FUNCTION public.chat_unread_since()
 RETURNS timestamp with time zone
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'extensions', 'pg_catalog'
AS $function$ select '2026-11-12 03:18:55.523458+00'::timestamptz $function$
;

CREATE OR REPLACE FUNCTION public.checkout_pay(p_kind text, p_ref uuid, p_card text, p_type text, p_installments integer DEFAULT 1, p_plan text DEFAULT NULL::text, p_months integer DEFAULT 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  q jsonb; v_brand text; v_last4 text; v_ok boolean; v_why text; v_order text; v_auth text; v_pay uuid; v_inst int := coalesce(p_installments, 1);
  r service_requests; pr promotions; pl plans; s subscriptions; st promo_settings; v_adv uuid; v_from timestamptz; v_end timestamptz; v_open int; v_max int; v_users uuid[];
  v_company uuid; v_candidate uuid; v_months int := coalesce(p_months, 1);
begin
  select b, l, ok, why into v_brand, v_last4, v_ok, v_why from (values
    ('visa_ok', 'Visa', '6623', true, ''),
    ('redcompra_ok', 'Redcompra', '7763', true, ''),
    ('mc_rechazo', 'Mastercard', '0568', false, 'Transacción rechazada por el banco emisor'),
    ('sin_fondos', 'Visa', '0002', false, 'Fondos insuficientes')) t(k, b, l, ok, why) where k = p_card;
  if v_brand is null then raise exception 'En modo demostración solo se aceptan las tarjetas de prueba'; end if;
  if p_type not in ('credito', 'debito') then raise exception 'Elige crédito o débito'; end if;
  if (v_brand = 'Redcompra') <> (p_type = 'debito') then raise exception 'Esa tarjeta es de %', case when v_brand = 'Redcompra' then 'débito' else 'crédito' end; end if;
  if p_type = 'debito' then v_inst := 1; end if;
  if v_inst not in (1, 2, 3, 6, 12) then raise exception 'Cuotas no válidas'; end if;
  if (select count(*) from payment_attempts where user_id = auth.uid() and created_at > now() - interval '1 hour') >= 12 then
    raise exception 'Demasiados intentos de pago. Espera un momento e inténtalo de nuevo.'; end if;
  if p_kind = 'asesoria' then
    select * into r from service_requests where id = p_ref and candidate_id = auth.uid() for update;
    v_candidate := r.candidate_id;
  elsif p_kind = 'promocion' then
    select * into pr from promotions where id = p_ref for update;
    v_company := pr.company_id; v_candidate := pr.candidate_id;
  elsif p_kind = 'plan' then
    perform 1 from companies where id = p_ref for update;
    v_company := p_ref;
  end if;
  q := checkout_quote(p_kind, p_ref, p_plan, v_months);
  if q->>'reason' is not null then raise exception '%', q->>'reason'; end if;
  if p_kind = 'promocion' and v_ok then
    select * into st from promo_settings;
    select count(*) into v_open from promotions where target = pr.target and status = 'activa' and ends_at > now();
    v_max := case when pr.target = 'job' then st.max_jobs else st.max_profiles end;
    if v_open >= v_max and not exists (select 1 from promotions o where o.id = pr.renews_id and o.status = 'activa' and o.ends_at > now()) then
      raise exception 'Los espacios destacados están completos ahora. No se hizo ningún cobro; inténtalo en unos días.'; end if;
    if pr.target = 'job' and not exists (select 1 from jobs where id = pr.job_id and status = 'published') then raise exception 'La vacante no está publicada. No se hizo ningún cobro.'; end if;
    if pr.target = 'profile' and not coalesce((select is_public from candidate_profiles where user_id = pr.candidate_id), false) then raise exception 'Tu perfil está oculto para empresas. No se hizo ningún cobro.'; end if;
  end if;
  v_order := 'VK-' || to_char(now() at time zone 'America/Santiago', 'YYMMDD') || '-' || upper(substr(md5(gen_random_uuid()::text), 1, 6));
  if v_ok then
    v_auth := lpad((floor(random() * 1000000))::int::text, 6, '0');
    if p_kind = 'asesoria' then
      insert into payments (kind, request_id, candidate_id, amount_clp, method, note, paid_at, created_by, provider, provider_ref)
      values ('asesoria', r.id, r.candidate_id, r.price_clp, 'tarjeta', r.service_name, now(), auth.uid(), 'vinka_demo', v_order) returning id into v_pay;
      if r.assigned_to is null then
        v_adv := case when r.choice = 'asesor' then r.preferred_advisor else advisor_suggest(r.service_id) end;
        perform 1 from advisor_profiles where user_id = v_adv for update;
        if v_adv is null or advisor_unavailable_reason(v_adv, r.service_id) is not null then
          raise exception 'Tu asesor/a se quedó sin cupo justo ahora. No se hizo ningún cobro: vuelve a intentarlo o elige a otra persona.'; end if;
        perform service_do_assign(r.id, v_adv, null, 'pago');
      end if;
      update service_requests set status = 'en_curso', updated_at = now() where id = r.id returning * into r;
      perform log_service(r.id, 'estado', 'Estado: en curso', 'Pago con tarjeta aprobado (' || v_brand || ' ****' || v_last4 || ', orden ' || v_order || ')', null, false);
      perform notify_users(array[r.candidate_id], 'service_request', 'Pago aprobado: tu asesoría comenzó', r.service_name || ' · orden ' || v_order || '. Ya puedes conversar con tu asesor/a.', '/asesoria', true);
      perform notify_users(array[r.assigned_to], 'team_note', 'Pago confirmado: puedes comenzar', r.service_name, '/', true);
      perform notify_users(admin_ids(), 'service_request', 'Pago con tarjeta: ' || r.service_name, '$' || to_char(r.price_clp, 'FM999G999G999') || ' · orden ' || v_order, '/asesorias', false);
    elsif p_kind = 'plan' then
      select * into pl from plans where id = p_plan;
      select * into s from subscriptions where company_id = p_ref;
      v_from := case when s.plan_id = pl.id and s.status = 'active' then greatest(coalesce(s.current_period_end, now()), now()) else now() end;
      v_end := cl_end_of_day(v_from + make_interval(months => v_months));
      insert into payments (kind, company_id, amount_clp, net_clp, iva_clp, total_clp, months, plan_id, method, note, paid_at, created_by, provider, provider_ref)
      values ('plan', p_ref, (q->>'net')::int, (q->>'net')::int, (q->>'iva')::int, (q->>'total')::int, v_months, pl.id, 'tarjeta', q->>'title', now(), auth.uid(), 'vinka_demo', v_order) returning id into v_pay;
      insert into subscriptions (company_id, plan_id, status, current_period_end, note, updated_at, updated_by)
      values (p_ref, pl.id, 'active', v_end, 'Pago con tarjeta ' || v_order, now(), auth.uid())
      on conflict (company_id) do update set plan_id = excluded.plan_id, status = 'active', trial_ends_at = null,
        current_period_end = excluded.current_period_end, note = excluded.note, updated_at = now(), updated_by = auth.uid();
      insert into audit_logs (actor_id, action, entity, entity_id, detail)
      values (auth.uid(), 'payment', 'company', p_ref, jsonb_build_object('plan', pl.id, 'amount', (q->>'net')::int, 'months', v_months, 'method', 'tarjeta', 'order', v_order));
      perform notify_users(array(select unnest(company_staff(p_ref, array['owner', 'admin']))), 'plan', 'Pago aprobado',
        'Tu plan ' || pl.name || ' está activo hasta el ' || to_char(v_end at time zone 'America/Santiago', 'DD-MM-YYYY') || '. Orden ' || v_order || '.', '/plan', true);
      perform notify_users(admin_ids(), 'plan_request', 'Pago con tarjeta: plan ' || pl.name, (select display_name from companies where id = p_ref) || ' · orden ' || v_order, '/', false);
    else
      insert into payments (kind, company_id, candidate_id, amount_clp, net_clp, iva_clp, total_clp, method, note, paid_at, created_by, promotion_id, provider, provider_ref)
      values ('promocion', pr.company_id, pr.candidate_id, pr.total_clp, pr.net_clp, pr.iva_clp, pr.total_clp, 'tarjeta', q->>'title', now(), auth.uid(), pr.id, 'vinka_demo', v_order) returning id into v_pay;
      update promotions set status = 'activa', payment_id = v_pay, starts_at = now(), ends_at = now() + make_interval(days => pr.days),
        activated_by = auth.uid(), note = left('Pago con tarjeta ' || v_order, 300), updated_at = now() where id = pr.id;
      if pr.renews_id is not null then perform promo_apply_renewal(pr.id); end if;
      insert into audit_logs (actor_id, action, entity, entity_id, detail) values (auth.uid(), 'promo_activate', 'promotion', pr.id, jsonb_build_object('paid', true, 'method', 'tarjeta', 'order', v_order));
      if pr.target = 'job' then
        v_users := array(select unnest(company_staff(pr.company_id, array['owner', 'admin', 'recruiter', 'client'])));
        perform notify_users(v_users, 'promo', 'Tu vacante ya está destacada', '«' || (select title from jobs where id = pr.job_id) || '» aparece entre los primeros resultados. Orden ' || v_order || '.', '/vacantes/' || pr.job_id || '/destacar', true);
      else
        perform notify_users(array[pr.candidate_id], 'promo', 'Tu perfil ya está destacado', 'Las empresas verán tu perfil entre los primeros. Orden ' || v_order || '.', '/visibilidad', true);
      end if;
      perform notify_users(admin_ids(), 'promo_request', 'Pago con tarjeta: destacado', q->>'title' || ' · orden ' || v_order, '/promociones', false);
    end if;
  end if;
  insert into payment_attempts (kind, ref_id, plan_id, months, company_id, candidate_id, title, amount_clp, card_brand, card_last4, card_type, installments, status, reject_reason, order_code, auth_code, payment_id)
  values (p_kind, p_ref, case when p_kind = 'plan' then p_plan end, case when p_kind = 'plan' then v_months end, v_company, v_candidate, q->>'title', (q->>'total')::int,
    v_brand, v_last4, p_type, v_inst, case when v_ok then 'aprobado' else 'rechazado' end, v_why, v_order, v_auth, v_pay);
  return jsonb_build_object('status', case when v_ok then 'aprobado' else 'rechazado' end, 'reason', v_why, 'order', v_order, 'auth_code', v_auth,
    'amount', (q->>'total')::int, 'net', (q->>'net')::int, 'iva', (q->>'iva')::int, 'title', q->>'title', 'detail', q->>'detail',
    'brand', v_brand, 'last4', v_last4, 'type', p_type, 'installments', v_inst, 'paid_at', now(), 'merchant', q->>'merchant');
end $function$
;

CREATE OR REPLACE FUNCTION public.collab_send(p_job uuid, p_collab uuid, p_body text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_id uuid; v_to uuid[]; v_prev timestamptz; jt text;
begin
  if not collab_can_chat(p_job, p_collab) then raise exception 'No tienes acceso a esta conversación'; end if;
  if length(trim(coalesce(p_body, ''))) = 0 then raise exception 'Escribe un mensaje'; end if;
  select max(created_at) into v_prev from collab_messages where job_id = p_job and collaborator_id = p_collab and sender_id = auth.uid();
  insert into collab_messages (job_id, collaborator_id, sender_id, body) values (p_job, p_collab, auth.uid(), left(trim(p_body), 2000)) returning id into v_id;
  if v_prev is null or v_prev < now() - interval '10 minutes' then
    select title into jt from jobs where id = p_job;
    if auth.uid() = p_collab then
      select array[invited_by] into v_to from job_collaborators where job_id = p_job and user_id = p_collab;
    else
      v_to := array[p_collab];
    end if;
    perform notify_users(v_to, 'community', short_name(auth.uid()) || ' te escribió', jt || ': ' || left(trim(p_body), 120),
      '/vacantes/' || p_job || '/proceso?chat=' || p_collab, false);
  end if;
  return v_id;
end $function$
;

CREATE OR REPLACE FUNCTION public.community_feed(p_before timestamp with time zone DEFAULT NULL::timestamp with time zone, p_limit integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare adm boolean := is_admin();
begin
  if not (is_advisor() or adm) then raise exception 'La comunidad es solo para asesores de VINKA'; end if;
  return coalesce((
    select jsonb_agg(x order by x->>'created_at' desc) from (
      select jsonb_build_object(
        'id', p.id, 'body', p.body, 'created_at', p.created_at, 'hidden', p.hidden,
        'author_id', p.author_id, 'author', short_name(p.author_id), 'specialty', (select specialty from advisors where user_id = p.author_id),
        'mine', p.author_id = auth.uid(),
        'job', case when j.id is not null then jsonb_build_object('id', j.id, 'title', j.title, 'comuna', j.comuna, 'modality', j.modality, 'closed', j.status = 'closed') end,
        'can_invite', p.author_id = auth.uid() and j.id is not null and j.status <> 'closed' and can_manage(j.company_id),
        'comments', coalesce((select jsonb_agg(jsonb_build_object(
            'id', c.id, 'body', c.body, 'created_at', c.created_at, 'hidden', c.hidden,
            'author_id', c.author_id, 'author', short_name(c.author_id), 'mine', c.author_id = auth.uid(),
            'invited', j.id is not null and exists (select 1 from job_collaborators jc where jc.job_id = j.id and jc.user_id = c.author_id)
          ) order by c.created_at)
          from community_comments c where c.post_id = p.id and (not c.hidden or adm)), '[]'::jsonb)
      ) x
      from community_posts p left join jobs j on j.id = p.job_id
      where (not p.hidden or adm) and (p_before is null or p.created_at < p_before)
      order by p.created_at desc limit least(greatest(coalesce(p_limit, 30), 1), 50)
    ) s), '[]'::jsonb);
end $function$
;

CREATE OR REPLACE FUNCTION public.company_add_owner()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.parent_id is not null then return new; end if;
  insert into company_members (company_id, user_id, role) values (new.id, new.owner_id, 'owner');
  return new;
end $function$
;

CREATE OR REPLACE FUNCTION public.promo_track(p_ids uuid[], p_kind text, p_viewer text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v text; d date := (now() at time zone 'America/Santiago')::date; pid uuid;
begin
  if p_kind not in ('impression', 'click') or p_ids is null then return; end if;
  v := coalesce(auth.uid()::text, case when length(coalesce(p_viewer, '')) between 8 and 64 then 'a:' || p_viewer end);
  if v is null then return; end if;
  for pid in select distinct x from unnest(p_ids[1:30]) x loop
    continue when not exists (select 1 from promotions where id = pid and status = 'activa' and ends_at > now());
    continue when auth.uid() is null and (select count(*) from promo_seen where promotion_id = pid and kind = p_kind and day = d and viewer like 'a:%') >= 300;
    insert into promo_seen values (pid, v, p_kind, d) on conflict do nothing;
    if found then
      insert into promo_stats (promotion_id, day, impressions, clicks) values (pid, d, case when p_kind = 'impression' then 1 else 0 end, case when p_kind = 'click' then 1 else 0 end)
      on conflict (promotion_id, day) do update set impressions = promo_stats.impressions + excluded.impressions, clicks = promo_stats.clicks + excluded.clicks;
    end if;
  end loop;
end $function$
;
