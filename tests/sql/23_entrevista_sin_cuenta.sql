-- Entrevista sin cuenta y correos simulados (migración 20261209010000). Datos propios; todo se deshace con rollback.
begin;
create function pg_temp.act(u uuid) returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true); execute 'set local role authenticated'; end $$;
create function pg_temp.anon() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon'; end $$;
create function pg_temp.root() returns void language plpgsql as $$ begin execute 'reset role'; perform set_config('request.jwt.claims', '{}', true); end $$;
do $t$
declare own uuid := gen_random_uuid(); rec uuid := gen_random_uuid(); oth uuid := gen_random_uuid(); cand uuid := gen_random_uuid();
  co uuid; co2 uuid; job uuid; ext uuid; ext2 uuid; sl uuid; r jsonb; r2 jsonb; tok uuid; tok2 uuid; iv uuid; j jsonb; a text; msg text; n int; out text := '';
begin
  insert into auth.users (id, email, raw_user_meta_data) values
    (own, 'duena@ext.test', '{"role":"company","first_name":"Olga","last_name":"Dueña"}'),
    (rec, 'rec@ext.test', '{"role":"company","first_name":"Rita","last_name":"Recluta"}'),
    (oth, 'otra@ext.test', '{"role":"company","first_name":"Otto","last_name":"Otra"}'),
    (cand, 'cand@ext.test', '{"first_name":"Carla","last_name":"Cuenta"}');
  insert into companies (owner_id, display_name, legal_name, rut, verification_status) values (own, 'Ext SpA', 'Ext SpA', '76.111.222-8', 'verified') returning id into co;
  insert into companies (owner_id, display_name, legal_name, rut, verification_status) values (oth, 'Otra SpA', 'Otra SpA', '76.333.444-9', 'verified') returning id into co2;
  insert into company_members (company_id, user_id, role) values (co, rec, 'recruiter');
  insert into jobs (company_id, title, area, level, description, modality, schedule, contract, region, comuna, status)
    values (co, 'Bodeguero/a', 'logistica', 'junior', 'Recepción y despacho de mercadería en bodega, jornada completa.', 'presencial', 'completa', 'indefinido', 'Maule', 'Talca', 'published') returning id into job;
  insert into external_applicants (company_id, job_id, full_name, email, phone, stage, source) values (co, job, 'Ana María Externa', 'ana@ext.test', '+56 9 1111 2222', 'nuevo', 'Importación') returning id into ext;
  insert into external_applicants (company_id, job_id, full_name, email, stage, source) values (co, job, 'Beto Externo', '', 'contactado', 'Importación') returning id into ext2;
  insert into interview_slots (company_id, job_id, starts_at, ends_at, mode, meeting_url) values (co, job, now() + interval '3 days', now() + interval '3 days 30 minutes', 'online', 'https://meet.example.com/abc') returning id into sl;

  -- 1) La reclutadora propone un horario libre: queda «propuesta», el bloque reservado y un correo SIMULADO con el enlace
  perform pg_temp.act(rec);
  r := ext_interview_propose(ext, jsonb_build_object('starts_at', now() + interval '2 days', 'minutes', 45, 'mode', 'online', 'meeting_url', 'https://meet.example.com/xyz', 'notes', 'Trae tu carnet'));
  perform pg_temp.root(); select token, id into tok, iv from external_interviews where id = (r->>'id')::uuid;
  out := out || E'\n1 propuesta con correo simulado (no enviado) que lleva el enlace personal: '
    || ((select status from external_interviews where id = iv) = 'propuesta'
        and exists (select 1 from email_outbox m where m.id = (r->>'mail_id')::uuid and m.status = 'simulado' and m.to_email = 'ana@ext.test'
                    and m.link_path = '/entrevista/' || tok and m.subject like 'Ext SpA te propone una entrevista para Bodeguero/a' and m.body like 'Hola Ana,%Trae tu carnet%')
        and (select count(*) from net.http_request_queue where created_at > now() - interval '1 minute' and body::text like '%' || iv::text || '%') = 0);

  -- 2) Página pública con el enlace: solo primer nombre, empresa, vacante, hora y lugar; sin correo, teléfono ni notas internas de la ficha
  perform pg_temp.anon(); j := public_ext_interview(tok);
  out := out || E'\n2 el enlace muestra lo justo, sin correo ni teléfono: '
    || (j->>'first_name' = 'Ana' and j->>'company' = 'Ext SpA' and j->>'job_title' = 'Bodeguero/a' and j->>'meeting_url' = 'https://meet.example.com/xyz'
        and (j->>'can_respond')::boolean and j::text not like '%ana@ext.test%' and j::text not like '%1111%' and j::text not like '%Externa%');

  -- 3) Un enlace inventado no muestra nada ni permite responder
  begin perform public_ext_interview_respond(gen_random_uuid(), 'confirmar', ''); msg := 'respondió'; exception when others then msg := sqlerrm; end;
  out := out || E'\n3 enlace inventado: no muestra nada y no deja responder: ' || (public_ext_interview(gen_random_uuid()) is null and msg like 'Este enlace no es válido%');

  -- 4) Las tablas nuevas están cerradas: sin cuenta y con cuenta no se pueden leer directo
  begin perform 1 from external_interviews; msg := 'leyó'; exception when others then msg := 'bloqueado'; end;
  perform pg_temp.act(cand); begin select count(*) into n from email_outbox; msg := msg || '/' || case when n = 0 then 'vacío' else 'leyó' end; exception when others then msg := msg || '/bloqueado'; end;
  out := out || E'\n4 tablas cerradas para el público y para otras cuentas (' || msg || '): ' || (msg in ('bloqueado/bloqueado', 'bloqueado/vacío'));

  -- 5) Otra empresa no puede ver, proponer ni cancelar
  perform pg_temp.act(oth);
  begin perform ext_interviews_for(ext); a := 'vio'; exception when others then a := 'no'; end;
  begin perform ext_interview_propose(ext, jsonb_build_object('starts_at', now() + interval '2 days')); a := a || '/propuso'; exception when others then a := a || '/no'; end;
  begin perform ext_interview_cancel(iv, 'x'); a := a || '/canceló'; exception when others then a := a || '/no'; end;
  out := out || E'\n5 otra empresa no ve, no propone ni cancela: ' || (a = 'no/no/no');

  -- 6) La persona confirma desde el enlace: confirmada, avanza a Entrevista y el equipo recibe el aviso
  perform pg_temp.anon(); a := public_ext_interview_respond(tok, 'confirmar', '');
  perform pg_temp.root();
  out := out || E'\n6 confirma sin cuenta: entrevista confirmada, postulación en Entrevista y aviso al equipo: '
    || (a = 'confirmada' and (select status from external_interviews where id = iv) = 'confirmada' and (select stage from external_applicants where id = ext) = 'entrevista'
        and exists (select 1 from notifications where user_id = own and kind = 'ext_interview_confirmed' and title = 'Ana María Externa confirmó su entrevista')
        and exists (select 1 from notifications where user_id = rec and kind = 'ext_interview_confirmed'));

  -- 7) La empresa reprograma usando uno de sus bloques: la anterior queda cancelada, el enlace viejo lo dice y el bloque queda reservado
  perform pg_temp.act(own); r2 := ext_interview_propose(ext, jsonb_build_object('slot_id', sl));
  perform pg_temp.root(); select token into tok2 from external_interviews where id = (r2->>'id')::uuid;
  perform pg_temp.anon(); j := public_ext_interview(tok);
  begin perform public_ext_interview_respond(tok, 'confirmar', ''); msg := 'respondió'; exception when others then msg := sqlerrm; end;
  perform pg_temp.root();
  out := out || E'\n7 reprogramada con un bloque: la anterior cancelada (enlace viejo lo muestra y no deja responder) y el bloque reservado: '
    || ((r2->>'replaced')::boolean and j->>'status' = 'cancelada' and not (j->>'can_respond')::boolean and msg = 'La empresa canceló esta entrevista.'
        and (select status from interview_slots where id = sl) = 'booked' and (select count(*) from external_interviews where external_id = ext and status in ('propuesta','confirmada','pide_otro')) = 1);

  -- 8) Un bloque ya reservado no se puede usar para otra persona
  perform pg_temp.act(own); begin perform ext_interview_propose(ext2, jsonb_build_object('slot_id', sl)); msg := 'usó'; exception when others then msg := sqlerrm; end;
  out := out || E'\n8 bloque ocupado no se ofrece dos veces: ' || (msg = 'Ese horario ya no está disponible. Elige otro.');

  -- 9) La persona pide otro horario con un comentario: el bloque se libera y el equipo recibe el comentario
  perform pg_temp.anon(); a := public_ext_interview_respond(tok2, 'otro', 'Ese día trabajo, ¿puede ser en la tarde?');
  perform pg_temp.root();
  out := out || E'\n9 pide otro horario: queda registrado con su comentario, el bloque vuelve a estar libre y el equipo lo ve: '
    || (a = 'pide_otro' and (select status from interview_slots where id = sl) = 'open'
        and exists (select 1 from notifications where user_id = own and kind = 'ext_interview_other' and body = 'Ese día trabajo, ¿puede ser en la tarde?'));

  -- 9b) El Panel de la empresa lo muestra como pendiente con acceso directo a la ficha
  perform pg_temp.act(own);
  out := out || E'\n9b el Panel muestra «postulante pidió otro horario de entrevista» con enlace a su ficha: '
    || exists (select 1 from jsonb_array_elements(company_todo(co)) x where x->>'key' = 'otro_horario' and (x->>'n')::int = 1 and x->>'url' = '/vacantes/' || job || '/externo/' || ext);
  perform pg_temp.root();

  -- 10) La empresa cancela: correo simulado de cancelación (sin enlace) y la ficha muestra todo el historial
  perform pg_temp.act(own); r := ext_interview_propose(ext, jsonb_build_object('starts_at', now() + interval '4 days', 'mode', 'presencial', 'address', 'Av. Siempre Viva 123', 'comuna', 'Talca'));
  perform ext_interview_cancel((r->>'id')::uuid, 'Se cerró la vacante');
  j := ext_interviews_for(ext);
  out := out || E'\n10 cancelada por la empresa: correo simulado de cancelación con motivo y la ficha muestra las 3 entrevistas con sus correos: '
    || (jsonb_array_length(j) = 3 and j->0->>'status' = 'cancelada' and j->0->>'path' is null
        and j->0->'mails'->0->>'kind' = 'ext_interview_cancelled' and j->0->'mails'->0->>'body' like '%Motivo: Se cerró la vacante%' and j->0->'mails'->0->>'link_path' = '');

  -- 11) Validaciones: sin hora pasada, presencial con dirección, enlace https y postulantes terminados
  begin perform ext_interview_propose(ext, jsonb_build_object('starts_at', now() - interval '1 hour')); msg := 'ok'; exception when others then msg := sqlerrm; end;
  a := msg;
  begin perform ext_interview_propose(ext, jsonb_build_object('starts_at', now() + interval '2 days', 'mode', 'presencial')); msg := 'ok'; exception when others then msg := sqlerrm; end;
  a := a || ' | ' || msg;
  begin perform ext_interview_propose(ext, jsonb_build_object('starts_at', now() + interval '2 days', 'meeting_url', 'meet.example.com')); msg := 'ok'; exception when others then msg := sqlerrm; end;
  a := a || ' | ' || msg;
  perform pg_temp.root(); update external_applicants set stage = 'descartado' where id = ext2; perform pg_temp.act(own);
  begin perform ext_interview_propose(ext2, jsonb_build_object('starts_at', now() + interval '2 days')); msg := 'ok'; exception when others then msg := sqlerrm; end;
  a := a || ' | ' || msg;
  out := out || E'\n11 validaciones con mensajes claros: '
    || (a = 'Elige un horario con al menos 15 minutos de anticipación. | Indica la dirección de la entrevista presencial. | El enlace de la reunión debe empezar con https:// | Este postulante ya terminó su proceso.');

  -- 12) Agenda de la empresa: muestra solo las vigentes, y otra empresa no la ve
  r := ext_interview_propose(ext, jsonb_build_object('starts_at', now() + interval '5 days'));
  select count(*) into n from company_ext_agenda(co, now(), now() + interval '30 days');
  perform pg_temp.act(oth); select count(*) into a from company_ext_agenda(co, now(), now() + interval '30 days');
  out := out || E'\n12 agenda: 1 entrevista vigente para la empresa y nada para otra empresa: ' || (n = 1 and a = '0');
  perform pg_temp.root();
  -- 13) Modo demostración: cada correo simulado se despacha al servicio de correo (que lo entrega al administrador)
  select count(*) into n from net.http_request_queue q join email_outbox m on m.id = (q.body->>'id')::uuid where q.body->>'kind' = 'outbox' and m.company_id = co;
  out := out || E'\n13 cada correo simulado queda en cola para llegar al correo de demostración (' || n || ' en cola): ' || (n = (select count(*) from email_outbox where company_id = co) and n >= 4);
  raise notice '%', out;
  if out ~ ': false' then raise exception 'PRUEBA FALLIDA:%', out; end if;
end $t$;
rollback;
