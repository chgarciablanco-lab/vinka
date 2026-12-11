-- Recorrido completo contra la base aislada (auditoría 10-12, hallazgo 5): postulación sin cuenta → entrevista confirmada
-- → carta oferta aceptada (sigue en Oferta, no suma) → contratación confirmada por la empresa (suma una vez).
-- Verifica los estados guardados en la base en cada paso. Datos propios; todo se deshace con rollback.
begin;
create function pg_temp.act(u uuid) returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true); execute 'set local role authenticated'; end $$;
create function pg_temp.anon() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon'; end $$;
create function pg_temp.root() returns void language plpgsql as $$ begin execute 'reset role'; perform set_config('request.jwt.claims', '{}', true); end $$;
create function pg_temp.hired(c uuid) returns int language plpgsql as $$
declare r jsonb; begin perform pg_temp.act((select owner_id from companies where id = c)); r := company_report(c, 90); perform pg_temp.root();
  return coalesce((select sum((x->>'hired')::int) from jsonb_array_elements(r->'jobs') x), 0); end $$;
do $t$
declare own uuid := gen_random_uuid(); co uuid; job uuid; ext uuid; r jsonb; tok uuid; st uuid; a text; out text := '';
begin
  insert into auth.users (id, email, raw_user_meta_data) values (own, 'duena@recorrido.test', '{"role":"company","first_name":"Olga","last_name":"Dueña"}');
  insert into companies (owner_id, display_name, legal_name, rut, verification_status) values (own, 'Recorrido SpA', 'Recorrido SpA', '76.111.222-8', 'verified') returning id into co;
  insert into jobs (company_id, title, area, level, description, modality, schedule, contract, region, comuna, status)
    values (co, 'Cajero/a', 'ventas', 'junior', 'Atención de caja y clientes en sala de ventas, jornada completa.', 'presencial', 'completa', 'indefinido', 'Maule', 'Talca', 'published') returning id into job;

  -- 1) Postulación desde la página pública, sin cuenta
  perform pg_temp.anon(); a := public_apply(job, 'Carla Recorrido', 'carla@recorrido.test', '+56 9 2222 3333', 'Cajera', '', true, '');
  perform pg_temp.root(); select id, status_token into ext, st from external_applicants where job_id = job and email = 'carla@recorrido.test';
  out := out || E'\n1 postulación guardada como postulante nuevo de la vacante: ' || (ext is not null and (select stage from external_applicants where id = ext) = 'nuevo');

  -- 2) Entrevista propuesta y confirmada por la persona desde su enlace
  perform pg_temp.act(own); r := ext_interview_propose(ext, jsonb_build_object('starts_at', now() + interval '2 days', 'minutes', 30, 'mode', 'online', 'meeting_url', 'https://meet.example.com/r'));
  perform pg_temp.act(own); perform pipeline_move('externo', ext, job, 'entrevista');
  perform pg_temp.root(); select token into tok from external_interviews where id = (r->>'id')::uuid;
  perform pg_temp.anon(); perform public_ext_interview_respond(tok, 'confirmar', ''); perform pg_temp.root();
  out := out || E'\n2 entrevista confirmada y postulación en Entrevista: '
    || ((select status from external_interviews where id = (r->>'id')::uuid) = 'confirmada' and (select stage from external_applicants where id = ext) = 'entrevista');

  -- 3) Carta oferta enviada y aceptada: carta «aceptada», proceso en Oferta, Contratados sin cambios
  perform pg_temp.act(own); r := ext_offer_send(ext, '{"position":"Cajero/a","salary":600000,"contract":"indefinido","schedule":"completa","expires_on":"2030-01-01","letter":{"signer_name":"Olga Dueña","signer_title":"Gerenta"}}');
  perform pg_temp.root(); select token into tok from external_offers where id = (r->>'id')::uuid;
  perform pg_temp.anon(); perform public_ext_offer_respond(tok, true, ''); perform pg_temp.root();
  out := out || E'\n3 oferta aceptada: carta aceptada, postulación en Oferta y 0 contratados: '
    || ((select status from external_offers where id = (r->>'id')::uuid) = 'aceptada' and (select stage from external_applicants where id = ext) = 'oferta' and pg_temp.hired(co) = 0
        and public_ext_status(st)->>'stage' = 'oferta');

  -- 4) La empresa confirma la contratación: Contratado/a, 1 contratado, historial con el cambio
  perform pg_temp.act(own); perform pipeline_move('externo', ext, job, 'contratado'); perform pg_temp.root();
  out := out || E'\n4 contratación confirmada: Contratado/a, cuenta 1 vez y queda en el historial: '
    || ((select stage from external_applicants where id = ext) = 'contratado' and pg_temp.hired(co) = 1
        and exists (select 1 from pipeline_events where external_id = ext and kind = 'stage' and detail->>'to' = 'contratado')
        and public_ext_status(st)->>'stage' = 'contratado');
  raise notice '%', out;
  if out ~ ': false' then raise exception 'PRUEBA FALLIDA:%', out; end if;
end $t$;
rollback;
