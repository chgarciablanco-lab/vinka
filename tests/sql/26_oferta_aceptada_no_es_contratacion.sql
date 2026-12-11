-- Auditoría 10-12, hallazgo 1: aceptar una carta oferta NO es contratar. Con cuenta y sin cuenta, la carta queda «aceptada»,
-- el proceso sigue en «Oferta» y no suma a «Contratados» hasta que alguien autorizado confirme el ingreso (una sola vez).
-- Datos propios; todo se deshace con rollback.
begin;
create function pg_temp.act(u uuid) returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true); execute 'set local role authenticated'; end $$;
create function pg_temp.anon() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon'; end $$;
create function pg_temp.root() returns void language plpgsql as $$ begin execute 'reset role'; perform set_config('request.jwt.claims', '{}', true); end $$;
create function pg_temp.hired(c uuid) returns int language plpgsql as $$
declare r jsonb; begin perform pg_temp.act((select owner_id from companies where id = c)); r := company_report(c, 90); perform pg_temp.root();
  return coalesce((select sum((x->>'hired')::int) from jsonb_array_elements(r->'jobs') x), 0); end $$;
create function pg_temp.accepted(c uuid) returns int language plpgsql as $$
declare r jsonb; begin perform pg_temp.act((select owner_id from companies where id = c)); r := company_report(c, 90); perform pg_temp.root();
  return coalesce((select sum((x->>'offers_accepted')::int) from jsonb_array_elements(r->'jobs') x), 0); end $$;
do $t$
declare own uuid := gen_random_uuid(); cand uuid := gen_random_uuid(); viewer uuid := gen_random_uuid(); co uuid; job uuid; m uuid; ext uuid;
  ofr uuid; tok uuid; r jsonb; j jsonb; a text; msg text; n int; h0 int; out text := '';
  base jsonb := '{"position":"Vendedor/a","salary":720000,"contract":"indefinido","schedule":"completa","expires_on":"2030-01-01","letter":{"signer_name":"Olga Dueña","signer_title":"Gerenta"}}';
begin
  insert into auth.users (id, email, raw_user_meta_data) values
    (own, 'duena@acepta.test', '{"role":"company","first_name":"Olga","last_name":"Dueña"}'),
    (cand, 'ana@acepta.test', '{"first_name":"Ana","last_name":"Postula"}'),
    (viewer, 'eva@acepta.test', '{"role":"company","first_name":"Eva","last_name":"Evalúa"}');
  insert into companies (owner_id, display_name, legal_name, rut, verification_status) values (own, 'Acepta SpA', 'Acepta SpA', '76.333.444-9', 'verified') returning id into co;
  insert into company_members (company_id, user_id, role) values (co, viewer, 'viewer') on conflict do nothing;
  insert into jobs (company_id, title, area, level, description, modality, schedule, contract, region, comuna, status)
    values (co, 'Vendedor/a', 'ventas', 'junior', 'Atención de clientes en sala de ventas y caja, jornada completa.', 'presencial', 'completa', 'indefinido', 'Maule', 'Talca', 'published') returning id into job;
  insert into matches (job_id, candidate_id, company_id, stage) values (job, cand, co, 'entrevista') returning id into m;
  insert into external_applicants (company_id, job_id, full_name, email, stage, source) values (co, job, 'Berta Externa', 'berta@acepta.test', 'entrevista', 'Prueba') returning id into ext;
  h0 := pg_temp.hired(co);

  -- 1) Con cuenta: acepta → carta aceptada, proceso en Oferta, no suma a Contratados; el tablero lo marca como oferta aceptada
  perform pg_temp.act(own); ofr := send_offer(m, base);
  perform pg_temp.act(cand); perform respond_offer(ofr, true, 'Acepto');
  perform pg_temp.act(own); j := job_pipeline(job); perform pg_temp.root();
  out := out || E'\n1 con cuenta: aceptar deja la carta aceptada, el proceso en Oferta y no suma a Contratados: '
    || ((select status from offers where id = ofr) = 'aceptada' and (select stage from matches where id = m) = 'oferta' and pg_temp.hired(co) = h0);
  out := out || E'\n2 el tablero la muestra como «oferta aceptada» (no contratada): '
    || coalesce((select (x->>'offer_accepted')::boolean and x->>'stage' = 'oferta' from jsonb_array_elements(j->'cards') x where x->>'match_id' = m::text), false);
  out := out || E'\n3 el aviso a la empresa pide confirmar la contratación (ya no dice que quedó contratada): '
    || exists (select 1 from notifications where user_id = own and kind = 'offer_response' and body like '%confirma la contratación%' and body not like '%Quedó como contratado%');

  -- 4) Respuestas repetidas siguen bloqueadas
  perform pg_temp.act(cand); begin perform respond_offer(ofr, false, ''); msg := 'respondió'; exception when others then msg := sqlerrm; end;
  out := out || E'\n4 no se puede responder dos veces: ' || (msg = 'Esta oferta ya no está vigente');

  -- 5) Confirmar contratación: solo quien gestiona (quien solo evalúa no puede); queda en el historial y suma una sola vez
  perform pg_temp.act(viewer); begin perform pipeline_move('match', cand, job, 'contratado'); a := 'movió'; exception when others then a := 'negado'; end;
  perform pg_temp.act(own); perform pipeline_move('match', cand, job, 'contratado'); perform pipeline_move('match', cand, job, 'contratado');
  perform pg_temp.root();
  out := out || E'\n5 con cuenta: confirmar la contratación es explícito (quien solo evalúa no puede), queda en el historial y suma una sola vez: '
    || (a = 'negado' and (select stage from matches where id = m) = 'contratado' and pg_temp.hired(co) = h0 + 1
        and exists (select 1 from pipeline_events where candidate_id = cand and job_id = job and kind = 'stage' and detail->>'to' = 'contratado'));

  -- 6) Sin cuenta: acepta desde el enlace → aceptada, en Oferta, no suma; «Tu proceso» muestra la oferta aceptada (paso 4)
  perform pg_temp.act(own); r := ext_offer_send(ext, base); perform pg_temp.root(); select token into tok from external_offers where id = (r->>'id')::uuid;
  perform pg_temp.anon(); perform public_ext_offer_respond(tok, true, ''); perform pg_temp.root();
  j := public_ext_status((select status_token from external_applicants where id = ext));
  out := out || E'\n6 sin cuenta: aceptar deja la carta aceptada, en Oferta, sin sumar a Contratados, y «Tu proceso» lo muestra así: '
    || ((select status from external_offers where id = (r->>'id')::uuid) = 'aceptada' and (select stage from external_applicants where id = ext) = 'oferta'
        and pg_temp.hired(co) = h0 + 1 and j->>'stage' = 'oferta' and j->'offer'->>'status' = 'aceptada');
  perform pg_temp.act(own); j := job_pipeline(job); perform pg_temp.root();
  out := out || E'\n7 sin cuenta: el tablero la marca como «oferta aceptada»: '
    || coalesce((select (x->>'offer_accepted')::boolean from jsonb_array_elements(j->'cards') x where x->>'id' = ext::text), false);
  out := out || E'\n8 el reporte cuenta las 2 ofertas aceptadas (con y sin cuenta) aparte de las contrataciones: ' || (pg_temp.accepted(co) = 2);

  -- 9) Sin cuenta: confirmar → contratado una sola vez, con historial
  perform pg_temp.act(own); perform pipeline_move('externo', ext, job, 'contratado'); perform pipeline_move('externo', ext, job, 'contratado'); perform pg_temp.root();
  out := out || E'\n9 sin cuenta: confirmar la contratación suma una sola vez y queda en el historial: '
    || ((select stage from external_applicants where id = ext) = 'contratado' and pg_temp.hired(co) = h0 + 2
        and exists (select 1 from pipeline_events where external_id = ext and kind = 'stage' and detail->>'to' = 'contratado'));

  -- 10) Protecciones: carta retirada o vencida no se puede aceptar
  update external_applicants set stage = 'entrevista' where id = ext;
  perform pg_temp.act(own); r := ext_offer_send(ext, base); perform ext_offer_withdraw((r->>'id')::uuid); perform pg_temp.root();
  select token into tok from external_offers where id = (r->>'id')::uuid;
  perform pg_temp.anon(); begin perform public_ext_offer_respond(tok, true, ''); msg := 'aceptó'; exception when others then msg := sqlerrm; end;
  perform pg_temp.act(own); r := ext_offer_send(ext, base); perform pg_temp.root();
  update external_offers set expires_on = current_date - 3 where id = (r->>'id')::uuid; select token into tok from external_offers where id = (r->>'id')::uuid;
  perform pg_temp.anon(); begin perform public_ext_offer_respond(tok, true, ''); a := 'aceptó'; exception when others then a := sqlerrm; end; perform pg_temp.root();
  out := out || E'\n10 una carta retirada o vencida no se puede aceptar: ' || (msg = 'La empresa retiró esta oferta.' and a = 'La oferta venció. Contáctate con la empresa.');

  raise notice '%', out;
  if out ~ ': false' then raise exception 'PRUEBA FALLIDA:%', out; end if;
end $t$;
rollback;
