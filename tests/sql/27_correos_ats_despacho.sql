-- Auditoría 10-12, hallazgo 2: correos del ATS (entrevista, reprogramación y carta oferta) con destinatario y contenido
-- correctos, estado de despacho visible en la ficha y «toma» única del correo (reintentar no duplica). Rollback al final.
begin;
create function pg_temp.act(u uuid) returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true); execute 'set local role authenticated'; end $$;
create function pg_temp.anon() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon'; end $$;
create function pg_temp.root() returns void language plpgsql as $$ begin execute 'reset role'; perform set_config('request.jwt.claims', '{}', true); end $$;
do $t$
declare own uuid := gen_random_uuid(); rec uuid := gen_random_uuid(); oth uuid := gen_random_uuid();
  co uuid; co2 uuid; job uuid; ext uuid; ext2 uuid; r jsonb; r2 jsonb; tok uuid; tok2 uuid; o1 uuid; j jsonb; a text; msg text; n int; m1 uuid; m2 uuid; m3 uuid; c1 jsonb; c2 jsonb; out text := '';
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

  -- 1) Entrevista propuesta: el correo va a la persona, con su nombre, la empresa, el cargo y el enlace de la entrevista
  perform pg_temp.act(own); r := ext_interview_propose(ext, jsonb_build_object('starts_at', now() + interval '2 days', 'minutes', 30, 'mode', 'online', 'meeting_url', 'https://meet.example.com/a'));
  perform pg_temp.root(); m1 := (r->>'mail_id')::uuid; select token into tok from external_interviews where id = (r->>'id')::uuid;
  out := out || E'\n1 entrevista: destinatario, asunto, saludo y enlace correctos: '
    || exists (select 1 from email_outbox where id = m1 and kind = 'ext_interview_proposed' and to_email = 'ana@of.test' and to_name = 'Ana María Externa'
        and subject like '%Of SpA%entrevista%Bodeguero/a%' and body like 'Hola Ana,%' and link_path = '/entrevista/' || tok and extra_link_path like '/proceso/%');

  -- 2) Reprogramación: nueva propuesta reemplaza a la anterior; cada una con su propio correo y enlace
  perform pg_temp.act(own); r2 := ext_interview_propose(ext, jsonb_build_object('starts_at', now() + interval '3 days', 'minutes', 30, 'mode', 'presencial', 'address', 'Av. Uno 123', 'comuna', 'Talca'));
  perform pg_temp.root(); m2 := (r2->>'mail_id')::uuid; select token into tok2 from external_interviews where id = (r2->>'id')::uuid;
  out := out || E'\n2 reprogramación: un correo nuevo, a la misma persona, con el enlace nuevo (distinto del anterior): '
    || ((r2->>'replaced')::boolean and exists (select 1 from email_outbox where id = m2 and kind = 'ext_interview_proposed' and to_email = 'ana@of.test' and link_path = '/entrevista/' || tok2 and body like '%Av. Uno 123%')
        and tok2 <> tok and (select count(*) from email_outbox where related_id in ((r->>'id')::uuid, (r2->>'id')::uuid)) >= 2);

  -- 3) Carta oferta: correo a la persona con cargo, renta en formato chileno y enlace a la carta
  perform pg_temp.act(own); r := ext_offer_send(ext, base); perform pg_temp.root(); m3 := (r->>'mail_id')::uuid; select token into tok from external_offers where id = (r->>'id')::uuid;
  out := out || E'\n3 carta oferta: destinatario, asunto, renta $650.000 y enlace a la carta: '
    || exists (select 1 from email_outbox where id = m3 and kind = 'ext_offer_sent' and to_email = 'ana@of.test' and subject like 'Of SpA te envió una carta oferta: Bodeguero/a'
        and body like '%$650.000 líquido%' and link_path = '/oferta/' || tok);

  -- 4) La función de correos toma cada correo una sola vez: un segundo intento (reintento o aviso duplicado) no obtiene nada
  c1 := to_jsonb(email_outbox_claim(m3)); c2 := to_jsonb(email_outbox_claim(m3));
  out := out || E'\n4 un correo se toma una sola vez (reintentar no duplica el envío): '
    || (c1->>'id' = m3::text and c1->>'delivery_status' = 'enviando' and c2->>'id' is null);

  -- 5) Ya despachado (demo, enviado o simulado): no se vuelve a tomar; si falló, sí se puede reintentar
  update email_outbox set delivery_status = 'demo' where id = m1; update email_outbox set delivery_status = 'error_proveedor', delivery_detail = 'El proveedor de correo respondió 500' where id = m2;
  out := out || E'\n5 lo ya enviado no se reintenta; lo que falló sí: '
    || (to_jsonb(email_outbox_claim(m1))->>'id' is null and to_jsonb(email_outbox_claim(m2))->>'id' = m2::text);

  -- 6) Un intento que quedó a medias (más de 10 minutos en «enviando») se puede retomar; uno reciente no
  update email_outbox set delivery_status = 'enviando', delivered_at = now() - interval '11 minutes' where id = m1;
  out := out || E'\n6 un envío cortado se retoma después de 10 minutos, uno reciente no: '
    || (to_jsonb(email_outbox_claim(m1))->>'id' = m1::text and to_jsonb(email_outbox_claim(m1))->>'id' is null);

  -- 7) La ficha ve el resultado real del despacho de cada correo (sin la dirección del buzón de prueba)
  update email_outbox set delivery_status = 'demo', delivered_to = 'buzon@prueba.test' where id = m3;
  perform pg_temp.act(rec); j := ext_offers_for(ext); c1 := ext_interviews_for(ext); perform pg_temp.root();
  out := out || E'\n7 la ficha muestra el estado de despacho (demo, error, pendiente) y no expone el buzón de prueba: '
    || (j->0->'mails'->0->>'delivery_status' = 'demo' and j::text not like '%buzon@prueba.test%'
        and exists (select 1 from jsonb_array_elements(c1) x, jsonb_array_elements(x->'mails') y where y->>'delivery_status' = 'enviando'));

  -- 8) Solo la función de correos (servicio) puede tomar correos: ni la empresa ni alguien sin sesión
  perform pg_temp.act(own); begin perform email_outbox_claim(m3); a := 'tomó'; exception when others then a := 'negado'; end;
  perform pg_temp.anon(); begin perform email_outbox_claim(m3); a := a || '/tomó'; exception when others then a := a || '/negado'; end;
  perform pg_temp.root();
  out := out || E'\n8 solo el servicio de correos puede tomar un correo: ' || (a = 'negado/negado');
  raise notice '%', out;
  if out ~ ': false' then raise exception 'PRUEBA FALLIDA:%', out; end if;
end $t$;
rollback;
