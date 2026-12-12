-- Ley 21.719 (revisión del 12-12-2026): versión aceptada, video con autorización expresa, autorización de la propia persona
-- para evaluaciones, solicitudes de derechos con plazo, fuente de los datos en «Tu proceso», acceso y conservación. Rollback al final.
begin;
create function pg_temp.act(u uuid) returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true); execute 'set local role authenticated'; end $$;
create function pg_temp.anon() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon'; end $$;
create function pg_temp.root() returns void language plpgsql as $$ begin execute 'reset role'; perform set_config('request.jwt.claims', '{}', true); end $$;
create function pg_temp.fails(q text, msg text) returns boolean language plpgsql as $$
begin execute q; return false; exception when others then return position(msg in sqlerrm) > 0; end $$;
do $t$
declare own uuid := gen_random_uuid(); cand uuid := gen_random_uuid(); old uuid := gen_random_uuid(); adm uuid := gen_random_uuid(); other uuid := gen_random_uuid();
  co uuid; job uuid; ext uuid; tok uuid; ev uuid; ac uuid; link jsonb; ctoken text; r jsonb; rid uuid; ok boolean; out text := '';
begin
  -- 1) Registro: queda la versión vigente y su aceptación; una versión distinta no se registra como aceptada
  insert into auth.users (id, email, raw_user_meta_data) values
    (own, 'duena@ley.test', '{"role":"company","first_name":"Olga","last_name":"Ley","terms_accepted":true,"terms_version":"2.0"}'),
    (cand, 'cand@ley.test', '{"first_name":"Cami","last_name":"Ley","terms_accepted":true,"terms_version":"2.0"}'),
    (old, 'old@ley.test', '{"first_name":"Vieja","last_name":"Ley","terms_accepted":true,"terms_version":"1.0"}'),
    (adm, 'adm@ley.test', '{"first_name":"Ada","last_name":"Ley","terms_accepted":true}'),
    (other, 'otro@ley.test', '{"first_name":"Otro","last_name":"Ley","terms_accepted":true}');
  out := out || E'\n1 registro con versión vigente: versión y aceptación guardadas: ' || ((select terms_version from profiles where id = cand) = '2.0'
    and (select count(*) from legal_acceptances where user_id = cand and version = '2.0' and source = 'registro') = 1);
  out := out || E'\n2 registro con versión antigua: sin versión ni aceptación (debe aceptar la vigente): ' || ((select terms_version from profiles where id = old) is null
    and (select count(*) from legal_acceptances where user_id = old) = 0 and (select terms_accepted_at from profiles where id = old) is not null);
  perform pg_temp.act(old);
  ok := pg_temp.fails('select accept_legal(''1.0'')', 'ya no está vigente');
  perform accept_legal('2.0'); perform accept_legal('2.0');
  perform pg_temp.root();
  out := out || E'\n3 aceptar la versión vigente (dos veces) registra una sola aceptación; una antigua se rechaza: ' || (ok and (select terms_version from profiles where id = old) = '2.0'
    and (select count(*) from legal_acceptances where user_id = old and source = 'actualizacion') = 1);

  -- 2) Video: sin autorización no se publica; con autorización sí; al quitarlo se borra la autorización
  insert into companies (owner_id, display_name, legal_name, rut, verification_status) values (own, 'Ley SpA', 'Ley SpA', '76.111.222-8', 'verified') returning id into co;
  insert into jobs (company_id, title, area, level, description, modality, schedule, contract, region, comuna, status)
    values (co, 'Cajero/a', 'ventas', 'junior', 'Atención de caja y clientes en sala de ventas, jornada completa.', 'presencial', 'completa', 'indefinido', 'Maule', 'Talca', 'published') returning id into job;
  update candidate_profiles set is_public = true, intro_visibility = 'all' where user_id = cand;
  insert into matches (job_id, candidate_id, company_id, stage) values (job, cand, co, 'contacto');
  perform pg_temp.act(cand);
  ok := pg_temp.fails(format('update candidate_profiles set video_path = %L where user_id = %L', cand || '/intro-1.mp4', cand), 'autoriza');
  update candidate_profiles set video_path = cand || '/intro-1.mp4', video_consent_at = now() where user_id = cand;
  perform pg_temp.root();
  out := out || E'\n4 video sin autorización: rechazado; con autorización: guardado: ' || (ok and (select video_path is not null and video_consent_at is not null from candidate_profiles where user_id = cand));
  perform pg_temp.act(own);
  out := out || E'\n5 empresa con match ve el video autorizado: ' || (can_view_candidate_video(cand) and candidate_video_path(cand) is not null and (subject_detail(job, cand)->'candidate'->>'has_video')::boolean);
  perform pg_temp.root();
  update candidate_profiles set video_consent_at = null where user_id = cand;  -- video subido antes de esta versión (sin autorización)
  perform pg_temp.act(own);
  out := out || E'\n6 video sin autorización (anterior a la ley): la empresa no lo ve ni aparece «tiene video»: ' || (not can_view_candidate_video(cand) and candidate_video_path(cand) is null
    and not (subject_detail(job, cand)->'candidate'->>'has_video')::boolean);
  perform pg_temp.act(cand);
  out := out || E'\n7 la persona sí ve su propio video: ' || can_view_candidate_video(cand);
  update candidate_profiles set video_path = null where user_id = cand;
  perform pg_temp.root();
  out := out || E'\n8 al quitar el video se borra la autorización: ' || ((select video_consent_at from candidate_profiles where user_id = cand) is null);

  -- 3) Evaluación psicolaboral: autoriza la propia persona por enlace; puede retirarla; la declaración exige constancia
  insert into assessments (company_id, title, created_by) values (co, 'Jefe de local', own) returning id into ev;
  insert into assessment_candidates (assessment_id, full_name, email, created_by) values (ev, 'Pedro Pérez', 'pedro@ley.test', own) returning id into ac;
  perform pg_temp.act(other);
  ok := pg_temp.fails(format('select eval_consent_link(%L)', ac), 'Sin permiso');
  perform pg_temp.act(own);
  link := eval_consent_link(ac); ctoken := link->>'token';
  ok := ok and pg_temp.fails(format('select disc_create(%L)', ac), 'autorizó');
  ok := ok and pg_temp.fails(format('select eval_set_consent(%L, %L)', ac, 'sí'), 'Indica cómo');
  perform pg_temp.anon();
  r := public_eval_consent(ctoken);
  out := out || E'\n9 enlace: solo el equipo lo crea; sin autorización no hay DISC; la persona ve empresa y cargo sin cuenta: ' || (ok and r->>'status' = 'pendiente' and r->>'company' = 'Ley SpA'
    and r->>'first_name' = 'Pedro' and not (r ? 'email'));
  out := out || E'\n10 un enlace inventado no sirve: ' || (public_eval_consent('x' || ctoken)->>'status' = 'no_existe');
  perform public_eval_consent_respond(ctoken, true);
  perform pg_temp.root();
  out := out || E'\n11 la persona autoriza: queda con fecha y método «persona», y se avisa al equipo: ' || ((select consent_at is not null and consent_method = 'persona' and consent_by is null from assessment_candidates where id = ac)
    and exists (select 1 from notifications where user_id = own and kind = 'company_eval_consent' and title like 'Pedro autorizó%'));
  perform pg_temp.anon(); perform public_eval_consent_respond(ctoken, false); perform pg_temp.root();
  out := out || E'\n12 la persona retira su autorización: queda sin autorización y con fecha de retiro: ' || (select consent_at is null and consent_revoked_at is not null from assessment_candidates where id = ac);
  perform pg_temp.act(own); perform eval_set_consent(ac, 'Firmó autorización en papel el 10-12'); perform pg_temp.root();
  out := out || E'\n13 declaración del equipo con constancia: método «declarado» y la nota guardada: ' || (select consent_method = 'declarado' and consent_note like 'Firmó%' and consent_by = own from assessment_candidates where id = ac);
  perform pg_temp.act(own);
  out := out || E'\n14 la ficha de la evaluación muestra cómo se autorizó: ' || ((eval_detail(ev)->'candidates'->0->>'consent_method') = 'declarado');
  perform pg_temp.root();

  -- 4) Solicitudes de derechos: con cuenta (30 días), bloqueo (2 días hábiles), sin cuenta desde «Tu proceso», gestión por administración
  insert into admins (user_id) values (adm);
  perform pg_temp.act(cand);
  r := privacy_request_create('revision_humana', 'El puntaje de IA no considera mi experiencia en caja.');
  rid := (r->>'id')::uuid;
  ok := jsonb_array_length(my_privacy_requests()) = 1;
  perform pg_temp.root();
  out := out || E'\n15 solicitud con cuenta: plazo de 30 días y aviso a administración: ' || (ok and abs(extract(epoch from ((r->>'due_at')::timestamptz - (now() + interval '30 days')))) < 60
    and (select count(*) from notifications where user_id = adm and kind = 'admin_privacy_request') = 1);
  out := out || E'\n16 bloqueo: 2 días hábiles (viernes → martes; miércoles → viernes): ' || ((add_business_days('2026-12-11 10:00-03', 2) at time zone 'America/Santiago')::date = '2026-12-15'
    and (add_business_days('2026-12-09 10:00-03', 2) at time zone 'America/Santiago')::date = '2026-12-11');
  perform pg_temp.act(other);
  ok := pg_temp.fails('select admin_privacy_requests()', 'Sin permiso') and jsonb_array_length(my_privacy_requests()) = 0;
  perform pg_temp.act(adm);
  ok := ok and pg_temp.fails(format('select admin_privacy_request_update(%L, %L, %L)', rid, 'resuelta', 'ok'), 'Escribe la respuesta');
  perform admin_privacy_request_update(rid, 'resuelta', 'Revisamos el puntaje con la empresa y una persona revisó tu perfil.');
  perform pg_temp.root();
  out := out || E'\n17 otra cuenta no ve solicitudes ajenas; responder exige texto; la persona recibe el aviso: ' || (ok and (select status = 'resuelta' and resolved_by = adm from privacy_requests where id = rid)
    and exists (select 1 from notifications where user_id = cand and kind = 'privacy_response'));
  insert into external_applicants (company_id, job_id, full_name, email, source) values (co, job, 'Ana Externa', 'ana@ley.test', 'Computrabajo') returning id, status_token into ext, tok;
  perform pg_temp.anon();
  r := public_ext_status(tok);
  ok := r->>'source' = 'Computrabajo';
  perform public_privacy_request(tok, 'supresion', 'Quiero que borren mis datos.');
  ok := ok and pg_temp.fails(format('select public_privacy_request(%L, %L, %L)', gen_random_uuid(), 'acceso', ''), 'no es válido');
  perform pg_temp.root();
  out := out || E'\n18 sin cuenta: «Tu proceso» muestra la fuente; la solicitud llega a la empresa y a administración; un enlace falso no sirve: ' || (ok
    and (select company_id = co and external_id = ext from privacy_requests where external_id = ext)
    and exists (select 1 from notifications where user_id = own and kind = 'company_privacy_request'));

  -- 5) Acceso más completo
  perform pg_temp.act(cand);
  r := export_my_data();
  perform pg_temp.root();
  out := out || E'\n19 la copia de datos incluye aceptaciones, IA sobre la persona y su lógica, historial, vistas, evaluaciones y solicitudes: ' ||
    (r ?& array['aceptaciones_de_terminos', 'resultados_de_ia_sobre_ti', 'logica_de_la_ia', 'historial_de_etapas', 'vacantes_vistas', 'evaluaciones_y_tests', 'solicitudes_sobre_tus_datos']
     and jsonb_array_length(r->'aceptaciones_de_terminos') = 1 and jsonb_array_length(r->'solicitudes_sobre_tus_datos') = 1);

  -- 6) Conservación: correos simulados de más de 12 meses, DISC de más de 12 meses y evaluaciones abiertas de más de 24 meses se borran
  insert into email_outbox (company_id, kind, to_email, subject, body, created_at) values (co, 'ext_interview_proposed', 'x@ley.test', 'Viejo', 'Viejo', now() - interval '13 months'),
    (co, 'ext_interview_proposed', 'y@ley.test', 'Nuevo', 'Nuevo', now());
  insert into disc_tests (assessment_candidate_id, token_hash, status, created_at, completed_at) values (ac, 'h-viejo', 'completado', now() - interval '14 months', now() - interval '13 months');
  perform purge_old_data(); perform eval_purge();
  out := out || E'\n20 conservación: se borra el correo de hace 13 meses y el DISC respondido hace 13 meses; quedan los recientes: ' ||
    ((select count(*) from email_outbox where subject = 'Viejo') = 0 and (select count(*) from email_outbox where subject = 'Nuevo') = 1 and (select count(*) from disc_tests where token_hash = 'h-viejo') = 0
     and (select count(*) from assessments where id = ev) = 1);
  update assessments set created_at = now() - interval '25 months' where id = ev;
  perform eval_purge();
  out := out || E'\n21 una evaluación abierta de hace 25 meses se borra con sus datos: ' || ((select count(*) from assessments where id = ev) = 0 and (select count(*) from assessment_candidates where id = ac) = 0);
  raise notice '%', out;
  if out ~ ': false' or out ~ ': $' then raise exception 'PRUEBA FALLIDA:%', out; end if;
end $t$;
rollback;
