-- Oferta sin cuenta (migración 20261209050000). Datos propios; todo se deshace con rollback.
begin;
create function pg_temp.act(u uuid) returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true); execute 'set local role authenticated'; end $$;
create function pg_temp.anon() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon'; end $$;
create function pg_temp.root() returns void language plpgsql as $$ begin execute 'reset role'; perform set_config('request.jwt.claims', '{}', true); end $$;
do $t$
declare own uuid := gen_random_uuid(); rec uuid := gen_random_uuid(); oth uuid := gen_random_uuid();
  co uuid; co2 uuid; job uuid; ext uuid; ext2 uuid; r jsonb; r2 jsonb; tok uuid; tok2 uuid; o1 uuid; j jsonb; a text; msg text; n int; out text := '';
  base jsonb := '{"position":"Bodeguero/a","salary":650000,"salary_type":"liquido","contract":"indefinido","schedule":"completa","start_date":"2030-01-15","expires_on":"2030-01-05","benefits":"Colación","letter":{"signer_name":"Olga Dueña","signer_title":"Gerenta"}}';
begin
  insert into auth.users (id, email, raw_user_meta_data) values
    (own, 'duena@of.test', '{"role":"company","first_name":"Olga","last_name":"Dueña"}'),
    (rec, 'rec@of.test', '{"role":"company","first_name":"Rita","last_name":"Recluta"}'),
    (oth, 'otra@of.test', '{"role":"company","first_name":"Otto","last_name":"Otra"}');
  insert into companies (owner_id, display_name, legal_name, rut, verification_status) values (own, 'Of SpA', 'Of SpA', '76.111.222-8', 'verified') returning id into co;
  insert into companies (owner_id, display_name, legal_name, rut, verification_status) values (oth, 'Otra SpA', 'Otra SpA', '76.333.444-9', 'verified') returning id into co2;
  insert into company_members (company_id, user_id, role) values (co, rec, 'recruiter');
  insert into jobs (company_id, title, area, level, description, modality, schedule, contract, region, comuna, status)
    values (co, 'Bodeguero/a', 'logistica', 'junior', 'Recepción y despacho de mercadería en bodega, jornada completa.', 'presencial', 'completa', 'indefinido', 'Maule', 'Talca', 'published') returning id into job;
  insert into external_applicants (company_id, job_id, full_name, email, phone, stage, source) values (co, job, 'Ana María Externa', 'ana@of.test', '+56 9 1111 2222', 'entrevista', 'Importación') returning id into ext;
  insert into external_applicants (company_id, job_id, full_name, email, stage, source) values (co, job, 'Beto Externo', 'beto@of.test', 'contactado', 'Importación') returning id into ext2;

  -- 1) La dueña envía la carta: queda enviada, la postulación pasa a Oferta y se genera el correo simulado con el enlace
  perform pg_temp.act(own); r := ext_offer_send(ext, base);
  perform pg_temp.root(); select token, id into tok, o1 from external_offers where id = (r->>'id')::uuid;
  out := out || E'\n1 carta enviada: postulación en Oferta y correo simulado con el enlace personal: '
    || (r->>'status' = 'enviada' and (select stage from external_applicants where id = ext) = 'oferta'
        and exists (select 1 from email_outbox m where m.id = (r->>'mail_id')::uuid and m.kind = 'ext_offer_sent' and m.link_path = '/oferta/' || tok
                    and m.subject = 'Of SpA te envió una carta oferta: Bodeguero/a' and m.body like '%Renta mensual: $650.000 líquido%'));

  -- 2) Página pública: muestra la carta a su destinataria y nada interno (ni correo, ni teléfono, ni quién la creó como id)
  perform pg_temp.anon(); j := public_ext_offer(tok);
  out := out || E'\n2 el enlace muestra la carta (cargo, renta, firma, empresa) sin datos internos: '
    || (j->'offer'->>'position' = 'Bodeguero/a' and (j->'offer'->>'salary')::int = 650000 and j->'offer'->'letter'->>'signer_name' = 'Olga Dueña'
        and j->'company'->>'display_name' = 'Of SpA' and j->'candidate'->>'name' = 'Ana María Externa' and (j->>'can_respond')::boolean
        and j::text not like '%ana@of.test%' and j::text not like '%1111%' and j::text not like '%' || own::text || '%');

  -- 3) Enlace inventado: nada; y las tablas siguen cerradas
  begin perform public_ext_offer_respond(gen_random_uuid(), true, ''); msg := 'respondió'; exception when others then msg := sqlerrm; end;
  begin perform 1 from external_offers; a := 'leyó'; exception when others then a := 'bloqueado'; end;
  out := out || E'\n3 enlace inventado no muestra ni responde, y la tabla está cerrada: ' || (public_ext_offer(gen_random_uuid()) is null and msg = 'Este enlace no es válido.' and a = 'bloqueado');

  -- 4) Otra empresa no ve, no envía, no retira
  perform pg_temp.act(oth);
  begin perform ext_offers_for(ext); a := 'vio'; exception when others then a := 'no'; end;
  begin perform ext_offer_send(ext, base); a := a || '/envió'; exception when others then a := a || '/no'; end;
  begin perform ext_offer_withdraw(o1); a := a || '/retiró'; exception when others then a := a || '/no'; end;
  out := out || E'\n4 otra empresa no ve, no envía ni retira: ' || (a = 'no/no/no');

  -- 5) La persona acepta desde el enlace: aceptada, la postulación sigue en Oferta (aceptar no es contratar), aviso con correo al equipo; no se puede responder dos veces
  perform pg_temp.anon(); a := public_ext_offer_respond(tok, true, '¡Gracias!');
  begin perform public_ext_offer_respond(tok, false, ''); msg := 'respondió'; exception when others then msg := sqlerrm; end;
  perform pg_temp.root();
  out := out || E'\n5 acepta sin cuenta: queda en Oferta (no contratada), el equipo recibe aviso con correo y no puede responder de nuevo: '
    || (a = 'aceptada' and (select status from external_offers where id = o1) = 'aceptada' and (select stage from external_applicants where id = ext) = 'oferta'
        and exists (select 1 from notifications where user_id = own and kind = 'offer_response' and send_email and title = 'Ana María Externa aceptó la oferta' and body like '¡Gracias!%confirma la contratación%')
        and msg = 'Esta oferta ya fue respondida.');

  -- 6) Aprobación interna: con aprobación obligatoria, la carta de la reclutadora queda por aprobar (sin enlace ni correo) y el Panel lo muestra
  update companies set require_approval = true where id = co;
  perform pg_temp.act(rec); r := ext_offer_send(ext2, base);
  perform pg_temp.root(); select token into tok2 from external_offers where id = (r->>'id')::uuid;
  perform pg_temp.anon(); j := public_ext_offer(tok2);
  perform pg_temp.root(); select count(*) into n from email_outbox where related_id = (r->>'id')::uuid;
  perform pg_temp.act(own);
  out := out || E'\n6 por aprobar: sin enlace público ni correo, y el Panel de la dueña lo muestra con acceso a la ficha: '
    || (r->>'status' = 'por_aprobar' and j is null and n = 0
        and exists (select 1 from jsonb_array_elements(company_todo(co)) x where x->>'key' = 'ofertas_aprobar' and x->>'url' = '/vacantes/' || job || '/externo/' || ext2));

  -- 7) La reclutadora no puede aprobar; la dueña aprueba y recién ahí se envía
  perform pg_temp.act(rec); begin perform ext_offer_approve((r->>'id')::uuid, true); msg := 'aprobó'; exception when others then msg := sqlerrm; end;
  perform pg_temp.act(own); r2 := ext_offer_approve((r->>'id')::uuid, true);
  perform pg_temp.root();
  out := out || E'\n7 solo quien aprueba puede aprobar; al aprobar se envía con correo y la postulación pasa a Oferta: '
    || (msg like 'Solo un administrador%' and r2->>'status' = 'enviada' and (select stage from external_applicants where id = ext2) = 'oferta'
        and exists (select 1 from email_outbox where related_id = (r->>'id')::uuid and kind = 'ext_offer_sent'));

  -- 8) La persona no acepta, con comentario: rechazada y el equipo ve el comentario
  perform pg_temp.anon(); a := public_ext_offer_respond(tok2, false, 'Acepté otra oferta');
  perform pg_temp.root();
  out := out || E'\n8 no acepta con comentario: rechazada y el equipo lo ve: '
    || (a = 'rechazada' and (select response_note from external_offers where token = tok2) = 'Acepté otra oferta'
        and exists (select 1 from notifications where user_id = own and kind = 'offer_response' and title = 'Beto Externo no aceptó la oferta' and body = 'Acepté otra oferta'));

  -- 9) Reemplazo y retiro: una carta nueva retira la anterior; al retirar, el enlace lo muestra y hay correo de retiro
  update external_applicants set stage = 'oferta' where id = ext2;
  perform pg_temp.act(own);
  r := ext_offer_send(ext2, base || '{"salary":700000}'); r2 := ext_offer_send(ext2, base || '{"salary":720000}');
  perform ext_offer_withdraw((r2->>'id')::uuid);
  perform pg_temp.root(); select token into tok2 from external_offers where id = (r2->>'id')::uuid;
  perform pg_temp.anon(); j := public_ext_offer(tok2);
  begin perform public_ext_offer_respond(tok2, true, ''); msg := 'respondió'; exception when others then msg := sqlerrm; end;
  perform pg_temp.root();
  out := out || E'\n9 reemplazo retira la anterior; retiro con correo, el enlace lo muestra y no deja aceptar: '
    || ((r2->>'replaced')::boolean and (select status from external_offers where id = (r->>'id')::uuid) = 'retirada'
        and j->'offer'->>'status' = 'retirada' and msg = 'La empresa retiró esta oferta.'
        and exists (select 1 from email_outbox where related_id = (r2->>'id')::uuid and kind = 'ext_offer_withdrawn'));

  -- 10) Vencimiento: antes del proceso horario ya no se puede aceptar; el proceso la marca vencida, avisa al equipo y deja el correo a la persona
  update companies set require_approval = false where id = co;
  perform pg_temp.act(own); r := ext_offer_send(ext2, base);
  perform pg_temp.root(); update external_offers set expires_on = (now() at time zone 'America/Santiago')::date - 1 where id = (r->>'id')::uuid;
  select token into tok2 from external_offers where id = (r->>'id')::uuid;
  perform pg_temp.anon(); j := public_ext_offer(tok2);
  begin perform public_ext_offer_respond(tok2, true, ''); msg := 'respondió'; exception when others then msg := sqlerrm; end;
  perform pg_temp.root(); perform ext_expire_offers();
  out := out || E'\n10 vencida: no deja aceptar (se ve «vencida»), el proceso horario la marca, avisa al equipo y genera el correo a la persona: '
    || (j->'offer'->>'status' = 'vencida' and not (j->>'can_respond')::boolean and msg like 'La oferta venció%'
        and (select status from external_offers where id = (r->>'id')::uuid) = 'vencida'
        and exists (select 1 from notifications where user_id = own and kind = 'offer_expired' and title = 'Oferta vencida: Beto Externo')
        and exists (select 1 from email_outbox where related_id = (r->>'id')::uuid and kind = 'ext_offer_expired'));

  -- 11) Validaciones y ficha: fecha límite pasada, falta firma, postulante ya contratado (tras confirmar el ingreso); la ficha lista las cartas con sus correos
  perform pg_temp.act(own); perform pipeline_move('externo', ext, job, 'contratado');
  begin perform ext_offer_send(ext2, base || '{"expires_on":"2020-01-01"}'); msg := 'ok'; exception when others then msg := sqlerrm; end; a := msg;
  begin perform ext_offer_send(ext2, base || '{"letter":{}}'); msg := 'ok'; exception when others then msg := sqlerrm; end; a := a || ' | ' || msg;
  begin perform ext_offer_send(ext, base); msg := 'ok'; exception when others then msg := sqlerrm; end; a := a || ' | ' || msg;
  j := ext_offers_for(ext2);
  out := out || E'\n11 validaciones claras y la ficha lista las 4 cartas con sus correos, sin el enlace secreto en el listado: '
    || (a = 'La fecha límite para responder ya pasó. | Indica el nombre y el cargo de quien firma la carta | Este postulante ya terminó su proceso.'
        and jsonb_array_length(j) = 4 and j->0->>'status' = 'vencida' and j->0->'mails'->0->>'kind' = 'ext_offer_expired' and not (j->0 ? 'token'));
  perform pg_temp.root();
  -- 12) El vencimiento corre cada hora
  out := out || E'\n12 el vencimiento quedó programado cada hora: ' || exists (select 1 from cron.job where jobname = 'vinka-ofertas-sin-cuenta-vencidas' and command like '%ext_expire_offers%');
  raise notice '%', out;
  if out ~ ': false' then raise exception 'PRUEBA FALLIDA:%', out; end if;
end $t$;
rollback;
