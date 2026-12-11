-- Auditoría 11-12, hallazgo 09: cada indicador cuenta un hecho, en una población y una fecha definidas.
-- Enviadas = con evidencia de envío (no las que esperan aprobación ni las retiradas sin enviarse); aceptadas por fecha de
-- respuesta; contratados por fecha de confirmación (aunque el proceso empezara antes del período). Rollback al final.
begin;
create function pg_temp.act(u uuid) returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true); execute 'set local role authenticated'; end $$;
create function pg_temp.root() returns void language plpgsql as $$ begin execute 'reset role'; perform set_config('request.jwt.claims', '{}', true); end $$;
create function pg_temp.rep(c uuid, d int) returns jsonb language plpgsql as $$
declare r jsonb; begin perform pg_temp.act((select owner_id from companies where id = c)); r := company_report(c, d); perform pg_temp.root(); return r->'jobs'->0; end $$;
do $t$
declare own uuid := gen_random_uuid(); rec uuid := gen_random_uuid(); c1 uuid := gen_random_uuid(); c2 uuid := gen_random_uuid(); c3 uuid := gen_random_uuid();
  co uuid; job uuid; m1 uuid; m2 uuid; m3 uuid; o uuid; o2 uuid; j jsonb; out text := '';
  base jsonb := '{"position":"Cajero/a","salary":600000,"contract":"indefinido","schedule":"completa","expires_on":"2030-01-01","letter":{"signer_name":"Olga","signer_title":"Gerenta"}}';
begin
  insert into auth.users (id, email, raw_user_meta_data) values
    (own, 'duena@ind.test', '{"role":"company","first_name":"Olga","last_name":"Ind"}'), (rec, 'rec@ind.test', '{"role":"company","first_name":"Rita","last_name":"Ind"}'),
    (c1, 'c1@ind.test', '{"first_name":"Uno","last_name":"Ind"}'), (c2, 'c2@ind.test', '{"first_name":"Dos","last_name":"Ind"}'), (c3, 'c3@ind.test', '{"first_name":"Tres","last_name":"Ind"}');
  insert into companies (owner_id, display_name, legal_name, rut, verification_status, require_approval) values (own, 'Ind SpA', 'Ind SpA', '76.111.222-8', 'verified', true) returning id into co;
  insert into company_members (company_id, user_id, role) values (co, rec, 'recruiter');
  insert into jobs (company_id, title, area, level, description, modality, schedule, contract, region, comuna, status)
    values (co, 'Cajero/a', 'ventas', 'junior', 'Atención de caja y clientes en sala de ventas, jornada completa.', 'presencial', 'completa', 'indefinido', 'Maule', 'Talca', 'published') returning id into job;
  insert into matches (job_id, candidate_id, company_id, stage) values (job, c1, co, 'entrevista') returning id into m1;
  insert into matches (job_id, candidate_id, company_id, stage) values (job, c2, co, 'entrevista') returning id into m2;
  insert into matches (job_id, candidate_id, company_id, stage) values (job, c3, co, 'entrevista') returning id into m3;

  -- 1) Carta que espera aprobación: no cuenta como enviada
  perform pg_temp.act(rec); o := send_offer(m1, base); perform pg_temp.root();
  j := pg_temp.rep(co, 30);
  out := out || E'\n1 carta esperando aprobación: 0 enviadas: ' || ((select status from offers where id = o) = 'por_aprobar' and (j->>'offers_sent')::int = 0);

  -- 2) No aprobada (retirada sin enviarse): sigue en 0
  perform pg_temp.act(own); perform approve_offer(o, false); perform pg_temp.root();
  out := out || E'\n2 retirada sin enviarse: 0 enviadas: ' || ((pg_temp.rep(co, 30)->>'offers_sent')::int = 0);

  -- 3) Aprobada y enviada: 1; retirada DESPUÉS de enviada: sigue contando como enviada
  perform pg_temp.act(rec); o2 := send_offer(m2, base); perform pg_temp.act(own); perform approve_offer(o2, true); perform withdraw_offer(o2); perform pg_temp.root();
  out := out || E'\n3 enviada (aprobada) y luego retirada: cuenta 1 enviada: ' || ((pg_temp.rep(co, 30)->>'offers_sent')::int = 1);

  -- 4) Proceso iniciado hace 60 días y contratado hoy: cuenta en «últimos 30 días» (fecha de confirmación)
  update matches set created_at = now() - interval '60 days' where id = m3;
  perform pg_temp.act(own); perform pipeline_move('match', c3, job, 'contratado'); perform pg_temp.root();
  j := pg_temp.rep(co, 30);
  out := out || E'\n4 proceso iniciado hace 60 días y contratado hoy: 1 contratado en los últimos 30 días: ' || ((j->>'hired')::int = 1);

  -- 5) Contratación confirmada hace 45 días: no cuenta en 30 días, sí en 90
  update pipeline_events set created_at = now() - interval '45 days' where candidate_id = c3 and kind = 'stage' and detail->>'to' = 'contratado';
  out := out || E'\n5 contratación confirmada hace 45 días: 0 en 30 días y 1 en 90 días: ' || ((pg_temp.rep(co, 30)->>'hired')::int = 0 and (pg_temp.rep(co, 90)->>'hired')::int = 1);

  -- 6) Aceptada: por la fecha de respuesta (carta creada hace 40 días, respondida hoy → cuenta en 30 días)
  perform pg_temp.act(own); o := send_offer(m1, base); perform pg_temp.root();
  update offers set created_at = now() - interval '40 days' where id = o;
  perform pg_temp.act(c1); perform respond_offer(o, true, ''); perform pg_temp.root();
  out := out || E'\n6 carta creada hace 40 días y aceptada hoy: 1 aceptada en 30 días: ' || ((pg_temp.rep(co, 30)->>'offers_accepted')::int = 1);
  raise notice '%', out;
  if out ~ ': false' then raise exception 'PRUEBA FALLIDA:%', out; end if;
end $t$;
rollback;
