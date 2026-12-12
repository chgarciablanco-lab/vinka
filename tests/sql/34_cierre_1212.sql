-- Cierre de la auditoría del 12-12-2026: plazos de conservación con fechas simuladas en cada límite (justo antes y justo
-- después), entrega verificable de respuestas a solicitudes de privacidad e idempotencia. Todo dentro de una transacción que se
-- revierte al final: no se borra nada real.
begin;
create function pg_temp.act(u uuid) returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true); execute 'set local role authenticated'; end $$;
create function pg_temp.anon() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon'; end $$;
create function pg_temp.root() returns void language plpgsql as $$ begin execute 'reset role'; perform set_config('request.jwt.claims', '{}', true); end $$;
create function pg_temp.fails(q text, msg text) returns boolean language plpgsql as $$
begin execute q; return false; exception when others then return position(msg in sqlerrm) > 0; end $$;
create function pg_temp.ago(m numeric) returns timestamptz language sql as $$ select now() - make_interval(days => (m * 30.4375)::int) $$;
do $t$
declare own uuid := gen_random_uuid(); adm uuid := gen_random_uuid(); cand uuid := gen_random_uuid(); c2 uuid := gen_random_uuid(); c3 uuid := gen_random_uuid(); c4 uuid := gen_random_uuid();
  co uuid; job uuid; job2 uuid; ev_open_new uuid; ev_open_old uuid; ev_closed_recent uuid; ev_closed_old uuid; ev_closed_edge uuid;
  ac1 uuid; ac2 uuid; ac3 uuid; ext uuid; ext2 uuid; tok uuid; r jsonb; rid uuid; rid2 uuid; ob uuid; k uuid := gen_random_uuid(); ok boolean; out text := '';
begin
  insert into auth.users (id, email, raw_user_meta_data) values
    (own, 'duena@cierre.test', '{"role":"company","first_name":"Olga","last_name":"Cierre","terms_accepted":true}'),
    (adm, 'adm@cierre.test', '{"first_name":"Ada","last_name":"Cierre","terms_accepted":true}'),
    (cand, 'cand@cierre.test', '{"first_name":"Cami","last_name":"Cierre","terms_accepted":true}'),
    (c2, 'c2@cierre.test', '{"first_name":"Dos","last_name":"Cierre","terms_accepted":true}'),
    (c3, 'c3@cierre.test', '{"first_name":"Tres","last_name":"Cierre","terms_accepted":true}'),
    (c4, 'c4@cierre.test', '{"first_name":"Cuatro","last_name":"Cierre","terms_accepted":true}');
  insert into admins (user_id) values (adm);
  insert into companies (owner_id, display_name, legal_name, rut, verification_status) values (own, 'Cierre SpA', 'Cierre SpA', '76.111.222-8', 'verified') returning id into co;
  insert into jobs (company_id, title, area, level, description, modality, schedule, contract, region, comuna, status)
    values (co, 'Bodeguero/a', 'logistica', 'junior', 'Recepción y despacho de mercadería en bodega, jornada completa.', 'presencial', 'completa', 'indefinido', 'Maule', 'Talca', 'published') returning id into job;
  insert into jobs (company_id, title, area, level, description, modality, schedule, contract, region, comuna, status)
    values (co, 'Cajero/a', 'ventas', 'junior', 'Atención de caja y clientes en sala de ventas, jornada completa.', 'presencial', 'completa', 'indefinido', 'Maule', 'Talca', 'published') returning id into job2;

  -- ═════ A. Documentos de evaluación: desde su propia fecha de carga ═════
  insert into assessments (company_id, title, created_by, created_at) values (co, 'Abierta reciente', own, pg_temp.ago(30)) returning id into ev_open_old;
  -- La evaluación es antigua (30 meses), pero un documento se cargó hace 1 mes y otro hace 13 meses
  -- (la evaluación abierta de 30 meses igual se borra por la regla de 24 meses; por eso los documentos se prueban en una evaluación cerrada hace poco)
  insert into assessments (company_id, title, created_by, created_at, status, closed_at) values (co, 'Antigua cerrada hace 1 mes', own, pg_temp.ago(30), 'cerrada', pg_temp.ago(1)) returning id into ev_closed_recent;
  insert into assessment_files (assessment_id, kind, name, path, created_at) values
    (ev_closed_recent, 'cv', 'reciente.pdf', 'x/reciente.pdf', pg_temp.ago(1)),
    (ev_closed_recent, 'cv', 'casi-12.pdf', 'x/casi-12.pdf', pg_temp.ago(11.9)),
    (ev_closed_recent, 'cv', 'viejo.pdf', 'x/viejo.pdf', pg_temp.ago(12.1));
  insert into assessments (company_id, title, created_by, created_at) values (co, 'Abierta de 23 meses', own, pg_temp.ago(23)) returning id into ev_open_new;
  insert into assessments (company_id, title, created_by, created_at, status, closed_at) values (co, 'Cerrada hace 13 meses', own, pg_temp.ago(14), 'cerrada', pg_temp.ago(13)) returning id into ev_closed_old;
  insert into assessments (company_id, title, created_by, created_at, status, closed_at) values (co, 'Cerrada hace 11 meses', own, pg_temp.ago(12), 'cerrada', pg_temp.ago(11)) returning id into ev_closed_edge;
  -- DISC: respondido hace 11 y 13 meses; enviado hace 13 meses sin responder
  insert into assessment_candidates (assessment_id, full_name, email, created_by) values (ev_closed_recent, 'Pedro Pérez', 'p@cierre.test', own) returning id into ac1;
  insert into assessment_candidates (assessment_id, full_name, email, created_by) values (ev_open_new, 'Rosa Ruiz', 'r@cierre.test', own) returning id into ac2;
  insert into assessment_candidates (assessment_id, full_name, email, created_by) values (ev_closed_recent, 'Luis Lara', 'l@cierre.test', own) returning id into ac3;
  insert into disc_tests (assessment_candidate_id, token_hash, status, created_at, completed_at) values
    (ac1, 'h-11', 'completado', pg_temp.ago(12), pg_temp.ago(11)),
    (ac3, 'h-13', 'completado', pg_temp.ago(14), pg_temp.ago(13)),
    (ac2, 'h-pend', 'enviado', pg_temp.ago(13), null);
  perform eval_purge();
  out := out || E'\n1 documento cargado hace 1 mes y 11,9 meses: se conservan aunque la evaluación tenga 30 meses: ' ||
    ((select count(*) from assessment_files where name in ('reciente.pdf', 'casi-12.pdf')) = 2);
  out := out || E'\n2 documento cargado hace 12,1 meses: se elimina: ' || ((select count(*) from assessment_files where name = 'viejo.pdf') = 0);
  out := out || E'\n3 evaluación creada hace 30 meses y cerrada hace 1 mes: se conserva (antes se borraba): ' || exists (select 1 from assessments where id = ev_closed_recent);
  out := out || E'\n4 cerrada hace 11 meses: se conserva; cerrada hace 13 meses: se elimina: ' || (exists (select 1 from assessments where id = ev_closed_edge) and not exists (select 1 from assessments where id = ev_closed_old));
  out := out || E'\n5 abierta de 23 meses: se conserva; abierta de 30 meses: se elimina: ' || (exists (select 1 from assessments where id = ev_open_new) and not exists (select 1 from assessments where id = ev_open_old));
  out := out || E'\n6 DISC respondido hace 11 meses se conserva; hace 13 meses y pendiente de 13 meses se eliminan: ' ||
    ((select count(*) from disc_tests where token_hash = 'h-11') = 1 and (select count(*) from disc_tests where token_hash in ('h-13', 'h-pend')) = 0);
  out := out || E'\n7 los archivos borrados quedan sin dueño para la limpieza de almacenamiento: ' ||
    not exists (select 1 from assessment_files where path = 'x/viejo.pdf');

  -- ═════ B. Notas y evaluaciones de procesos: desde el cierre del proceso o de la vacante ═════
  insert into matches (job_id, candidate_id, company_id, stage, stage_changed_at, created_at) values
    (job, cand, co, 'descartado', pg_temp.ago(11), pg_temp.ago(14)),   -- cerrado hace 11 meses: se conserva
    (job, c2, co, 'contratado', pg_temp.ago(13), pg_temp.ago(14)),     -- cerrado hace 13 meses: se borra
    (job, c3, co, 'entrevista', pg_temp.ago(23), pg_temp.ago(30)),     -- abierto sin movimiento 23 meses: se conserva
    (job, c4, co, 'contacto', pg_temp.ago(25), pg_temp.ago(30));       -- abierto sin movimiento 25 meses: se borra
  insert into candidate_notes (company_id, job_id, candidate_id, author_id, body)
    select co, job, u, own, 'nota ' || u from unnest(array[cand, c2, c3, c4]) u;
  insert into evaluations (company_id, job_id, candidate_id, author_id, overall, recommendation)
    select co, job, u, own, 3, 'tal_vez' from unnest(array[cand, c2, c3, c4]) u;
  -- Vacante cerrada hace 13 meses pero editada ayer: cuenta el cierre, no la edición
  insert into candidate_job_actions (job_id, candidate_id, action) values (job2, cand, 'interest');
  insert into candidate_notes (company_id, job_id, candidate_id, author_id, body) values (co, job2, cand, own, 'nota job2');
  update jobs set status = 'closed' where id = job2;
  out := out || E'\n8 al cerrar una vacante queda su fecha de cierre: ' || ((select closed_at from jobs where id = job2) is not null);
  update jobs set closed_at = pg_temp.ago(13), updated_at = now() where id = job2;
  perform purge_old_data();
  out := out || E'\n9 proceso cerrado hace 11 meses: notas y evaluaciones se conservan: ' ||
    (exists (select 1 from candidate_notes where job_id = job and candidate_id = cand) and exists (select 1 from evaluations where job_id = job and candidate_id = cand));
  out := out || E'\n10 proceso cerrado hace 13 meses: se eliminan: ' ||
    (not exists (select 1 from candidate_notes where job_id = job and candidate_id = c2) and not exists (select 1 from evaluations where job_id = job and candidate_id = c2));
  out := out || E'\n11 proceso abierto sin movimiento: 23 meses se conserva, 25 meses se elimina: ' ||
    (exists (select 1 from candidate_notes where job_id = job and candidate_id = c3) and not exists (select 1 from candidate_notes where job_id = job and candidate_id = c4));
  out := out || E'\n12 vacante cerrada hace 13 meses y editada ayer: se usa la fecha de cierre (se elimina): ' ||
    not exists (select 1 from candidate_notes where job_id = job2);

  -- ═════ C. Registros con plazo propio: límites de 12, 24 y 36 meses ═════
  insert into email_outbox (company_id, kind, to_email, subject, body, created_at) values
    (co, 'ext_interview_proposed', 'a@cierre.test', 'c11', 'x', pg_temp.ago(11.9)), (co, 'ext_interview_proposed', 'b@cierre.test', 'c13', 'x', pg_temp.ago(12.1));
  insert into candidate_tags (company_id, subject_id, tag, created_at) values (co, cand, 'tag23', pg_temp.ago(23.9)), (co, c2, 'tag25', pg_temp.ago(24.1));
  insert into ai_log (task, created_at) values ('t23', pg_temp.ago(23.9)), ('t25', pg_temp.ago(24.1));
  insert into audit_logs (action, entity, created_at) values ('a35', 'x', pg_temp.ago(35.9)), ('a37', 'x', pg_temp.ago(36.1));
  insert into pipeline_events (company_id, job_id, kind, created_at) values (co, job, 'p35', pg_temp.ago(35.9)), (co, job, 'p37', pg_temp.ago(36.1));
  insert into external_applicants (company_id, job_id, full_name, email, created_at, stage_changed_at) values
    (co, job, 'Ext Once', 'e11@cierre.test', pg_temp.ago(14), pg_temp.ago(11.9)), (co, job, 'Ext Trece', 'e13@cierre.test', pg_temp.ago(14), pg_temp.ago(12.1));
  insert into privacy_requests (email, name, kind, due_at, status, resolved_at, response) values
    ('', 'P35', 'acceso', now(), 'resuelta', pg_temp.ago(35.9), 'respuesta'), ('', 'P37', 'acceso', now(), 'resuelta', pg_temp.ago(36.1), 'respuesta'),
    ('', 'Abierta', 'acceso', now(), 'recibida', null, '');
  perform purge_old_data();
  out := out || E'\n13 correos: 11,9 meses se conserva, 12,1 meses se elimina: ' || ((select count(*) from email_outbox where subject = 'c11') = 1 and (select count(*) from email_outbox where subject = 'c13') = 0);
  out := out || E'\n14 registro de IA: 23,9 meses se conserva, 24,1 se elimina: ' || ((select count(*) from ai_log where task = 't23') = 1 and (select count(*) from ai_log where task = 't25') = 0);
  out := out || E'\n14b etiquetas: 23,9 meses se conservan, 24,1 se eliminan: ' || ((select count(*) from candidate_tags where tag = 'tag23') = 1 and (select count(*) from candidate_tags where tag = 'tag25') = 0);
  out := out || E'\n15 auditoría e historial: 35,9 meses se conservan, 36,1 se eliminan: ' || ((select count(*) from audit_logs where action = 'a35') = 1 and (select count(*) from audit_logs where action = 'a37') = 0
    and (select count(*) from pipeline_events where kind = 'p35') = 1 and (select count(*) from pipeline_events where kind = 'p37') = 0);
  out := out || E'\n16 postulante sin cuenta: 11,9 meses desde su última etapa se conserva, 12,1 se elimina: ' ||
    ((select count(*) from external_applicants where full_name = 'Ext Once') = 1 and (select count(*) from external_applicants where full_name = 'Ext Trece') = 0);
  out := out || E'\n17 solicitudes: respondida hace 35,9 meses se conserva, 36,1 se elimina, abierta nunca: ' ||
    ((select count(*) from privacy_requests where name = 'P35') = 1 and (select count(*) from privacy_requests where name = 'P37') = 0 and (select count(*) from privacy_requests where name = 'Abierta') = 1);

  -- ═════ D. Respuestas a solicitudes: comunicación verificable ═════
  insert into external_applicants (company_id, job_id, full_name, email, source) values (co, job, 'Ana Externa', 'ana@cierre.test', 'Computrabajo') returning id, status_token into ext, tok;
  perform pg_temp.anon();
  r := public_privacy_request(tok, 'supresion', 'Borren mis datos', k);
  rid := (r->>'id')::uuid;
  r := public_privacy_request(tok, 'supresion', 'Borren mis datos', k);   -- reintento con la misma clave
  perform pg_temp.root();
  out := out || E'\n18 reintentar con la misma clave no duplica la solicitud: ' || ((r->>'id')::uuid = rid and (r->>'repeated')::boolean and (select count(*) from privacy_requests where external_id = ext) = 1);
  perform pg_temp.act(adm);
  perform admin_privacy_request_update(rid, 'en_curso', '');
  perform pg_temp.root();
  out := out || E'\n19 sin respuesta aún: estado «sin_respuesta», no comunicada: ' || ((select privacy_comm(p) from privacy_requests p where id = rid)->>'status' = 'sin_respuesta');
  perform pg_temp.act(adm);
  perform admin_privacy_request_update(rid, 'resuelta', 'Eliminamos tus datos del proceso de Bodeguero/a.');
  perform pg_temp.root();
  select response_outbox_id into ob from privacy_requests where id = rid;
  r := (select privacy_comm(p) from privacy_requests p where id = rid);
  out := out || E'\n20 al responder se crea el correo con enlace a «Tu proceso» y queda «pendiente» (registrarla no es comunicarla): ' ||
    (ob is not null and r->>'status' = 'pendiente' and not (r->>'communicated')::boolean
     and (select kind = 'privacy_response' and to_email = 'ana@cierre.test' and extra_link_path = '/proceso/' || tok and body like '%Eliminamos tus datos%' from email_outbox where id = ob));
  out := out || E'\n21 quedan responsable y fecha: ' || (select resolved_by = adm and resolved_at is not null from privacy_requests where id = rid);
  -- Envío fallido → «fallida» con el detalle; reintentar no aplica a uno ya enviado
  update email_outbox set delivery_status = 'error_proveedor', delivery_detail = 'El proveedor de correo respondió 500', delivered_at = now() where id = ob;
  r := (select privacy_comm(p) from privacy_requests p where id = rid);
  out := out || E'\n22 correo fallido: estado «fallida» con el motivo: ' || (r->>'status' = 'fallida' and r->>'detail' like '%500%' and not (r->>'communicated')::boolean);
  perform pg_temp.act(adm);
  out := out || E'\n23 un fallido se puede reintentar: ' || (admin_privacy_resend(rid) = 'reintentando');
  perform pg_temp.root();
  update email_outbox set delivery_status = 'demo', delivery_detail = 'Enviado al buzón de prueba', delivered_at = now() where id = ob;
  r := (select privacy_comm(p) from privacy_requests p where id = rid);
  out := out || E'\n24 modo demostración: estado «demo» y no cuenta como comunicada a la persona: ' || (r->>'status' = 'demo' and not (r->>'communicated')::boolean);
  update email_outbox set delivery_status = 'simulado' where id = ob;
  out := out || E'\n25 modo prueba: estado «prueba», no comunicada: ' || ((select privacy_comm(p) from privacy_requests p where id = rid)->>'status' = 'prueba');
  update email_outbox set delivery_status = 'enviado', delivered_at = now() where id = ob;
  r := (select privacy_comm(p) from privacy_requests p where id = rid);
  out := out || E'\n26 modo real enviado: «enviada» por correo con fecha: ' || (r->>'status' = 'enviada' and r->>'channel' = 'correo' and r->>'at' is not null and (r->>'communicated')::boolean);
  perform pg_temp.act(adm);
  ok := pg_temp.fails(format('select admin_privacy_resend(%L)', rid), 'ya se procesó');
  perform pg_temp.root();
  out := out || E'\n27 un correo ya enviado no se reenvía: ' || ok;
  delete from email_outbox where id = ob;   -- la limpieza de correos (12 meses) no borra la evidencia
  out := out || E'\n28 la evidencia del envío sobrevive a la limpieza de correos: ' || ((select privacy_comm(p) from privacy_requests p where id = rid)->>'status' = 'enviada');
  -- Seguimiento con el enlace personal
  perform pg_temp.anon();
  r := public_ext_status(tok);
  ok := jsonb_array_length(r->'privacy_requests') = 1 and r->'privacy_requests'->0->>'response' like 'Eliminamos%';
  ok := ok and public_privacy_seen(tok) = 1 and public_privacy_seen(tok) = 0;
  perform pg_temp.root();
  r := (select privacy_comm(p) from privacy_requests p where id = rid);
  out := out || E'\n29 «Tu proceso» muestra la respuesta; abrirla queda registrado una vez como «leída» por enlace: ' || (ok and r->>'status' = 'leida' and r->>'channel' = 'enlace');
  -- Sin correo: pendiente por enlace
  insert into external_applicants (company_id, job_id, full_name, email) values (co, job, 'Sin Correo', '') returning id, status_token into ext2, tok;
  perform pg_temp.anon(); rid2 := (public_privacy_request(tok, 'acceso', '')->>'id')::uuid; perform pg_temp.root();
  perform pg_temp.act(adm); perform admin_privacy_request_update(rid2, 'resuelta', 'Te enviamos el detalle de tus datos.'); perform pg_temp.root();
  r := (select privacy_comm(p) from privacy_requests p where id = rid2);
  out := out || E'\n30 sin correo: «pendiente» por enlace, sin correo inventado: ' || (r->>'status' = 'pendiente' and r->>'channel' = 'enlace' and (select response_outbox_id is null from privacy_requests where id = rid2));
  -- Con cuenta: aviso en la app, idempotencia y lectura
  perform pg_temp.act(cand);
  rid := (privacy_request_create('acceso', 'Quiero ver mis datos', k)->>'id')::uuid;
  ok := (privacy_request_create('acceso', 'Quiero ver mis datos', k)->>'id')::uuid = rid and jsonb_array_length(my_privacy_requests()) = 1;
  perform pg_temp.act(adm);
  perform admin_privacy_request_update(rid, 'resuelta', 'Adjuntamos el detalle en tu cuenta.');
  perform admin_privacy_request_update(rid, 'resuelta', 'Adjuntamos el detalle en tu cuenta.');   -- doble clic: no duplica el aviso
  perform pg_temp.root();
  r := (select privacy_comm(p) from privacy_requests p where id = rid);
  out := out || E'\n31 con cuenta: una sola solicitud al reintentar, «enviada» como aviso en la app, sin aviso duplicado: ' || (ok and r->>'status' = 'enviada' and r->>'channel' = 'aviso en la app'
    and (select count(*) from notifications where user_id = cand and kind = 'privacy_response') = 1);
  perform pg_temp.act(cand); perform privacy_mark_seen(); perform pg_temp.root();
  out := out || E'\n32 al verla en Mi cuenta queda «leída» por cuenta: ' || ((select privacy_comm(p) from privacy_requests p where id = rid)->>'channel' = 'cuenta');
  perform pg_temp.act(cand);
  ok := pg_temp.fails('select admin_privacy_resend(gen_random_uuid())', 'Sin permiso') and pg_temp.fails('select admin_privacy_requests()', 'Sin permiso');
  perform pg_temp.root();
  out := out || E'\n33 solo administración puede ver y reenviar respuestas: ' || ok;
  perform pg_temp.act(adm);
  r := admin_privacy_requests();
  perform pg_temp.root();
  out := out || E'\n34 la lista de administración trae el estado de comunicación de cada solicitud: ' || (select bool_and(x ? 'comm') from jsonb_array_elements(r) x);
  perform pg_temp.act(cand);
  r := export_my_data();
  perform pg_temp.root();
  out := out || E'\n35 la copia de mis datos incluye plazo y comunicación de cada solicitud: ' || coalesce((select bool_and(x ? 'comunicacion' and x ? 'plazo') and count(*) > 0 from jsonb_array_elements(r->'solicitudes_sobre_tus_datos') x), false);
  raise notice '%', out;
  if out ~ ': false' or out ~ ': $' then raise exception 'PRUEBA FALLIDA:%', out; end if;
end $t$;
rollback;
