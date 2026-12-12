-- «Tu proceso» para postulantes sin cuenta (migración 20261210010000). Datos propios; todo se deshace con rollback.
begin;
create function pg_temp.act(u uuid) returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true); execute 'set local role authenticated'; end $$;
create function pg_temp.anon() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon'; end $$;
create function pg_temp.root() returns void language plpgsql as $$ begin execute 'reset role'; perform set_config('request.jwt.claims', '{}', true); end $$;
do $t$
declare own uuid := gen_random_uuid(); rec uuid := gen_random_uuid(); oth uuid := gen_random_uuid();
  co uuid; co2 uuid; job uuid; ext uuid; ext2 uuid; r jsonb; r2 jsonb; tok uuid; tok2 uuid; o1 uuid; j jsonb; a text; msg text; n int; st uuid; st2 uuid; p text; ivtok uuid; out text := '';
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

  select status_token into st from external_applicants where id = ext;
  select status_token into st2 from external_applicants where id = ext2;

  -- 1) Cada postulante tiene su propio enlace, distinto del resto
  out := out || E'\n1 cada postulante externo tiene un enlace propio: ' || (st is not null and st2 is not null and st <> st2);

  -- 2) Sin sesión, el enlace muestra nombre de pila, empresa, cargo y etapa; nada interno
  perform pg_temp.root(); insert into candidate_notes (job_id, external_id, author_id, body) values (job, ext, own, 'NOTA INTERNA SECRETA');
  perform pg_temp.anon(); j := public_ext_status(st);
  out := out || E'\n2 el enlace muestra nombre de pila, empresa, cargo y etapa (Entrevista, paso 3): '
    || (j->>'first_name' = 'Ana' and j->'company'->>'display_name' = 'Of SpA' and j->>'job_title' = 'Bodeguero/a' and j->>'stage' = 'entrevista' and (j->>'step')::int = 3);
  -- La fuente sí se informa: la Ley 21.719 (art. 14 ter j) pide decirle a la persona de dónde se obtuvieron sus datos
  out := out || E'\n3 no muestra correo, teléfono, apellido, notas ni identificadores internos; sí la fuente de los datos: '
    || (j::text not like '%ana@of.test%' and j::text not like '%1111%' and j::text not like '%Externa%' and j->>'source' = 'Importación'
        and j::text not like '%SECRETA%' and j::text not like '%' || ext::text || '%' and j::text not like '%' || co::text || '%');

  -- 4) Enlace inventado: nada; y las tablas siguen cerradas sin sesión
  begin select count(*) into n from external_applicants; a := case when n = 0 then 'cerrada' else 'leyó' end; exception when others then a := 'cerrada'; end;
  out := out || E'\n4 enlace inventado no muestra nada y sin sesión no se puede leer la tabla: ' || (public_ext_status(gen_random_uuid()) is null and a = 'cerrada');

  -- 5) Entrevista propuesta: aparece con su enlace; el correo suma «Ver todo mi proceso»
  perform pg_temp.act(own); r := ext_interview_propose(ext, jsonb_build_object('starts_at', now() + interval '2 days', 'minutes', 45, 'mode', 'online', 'meeting_url', 'https://meet.example.com/xyz'));
  perform pg_temp.root(); select token into ivtok from external_interviews where id = (r->>'id')::uuid;
  perform pg_temp.anon(); j := public_ext_status(st);
  out := out || E'\n5 la entrevista pendiente aparece con su enlace para responder: ' || (j->'interview'->>'status' = 'propuesta' and j->'interview'->>'path' = '/entrevista/' || ivtok);
  perform pg_temp.root();
  out := out || E'\n6 el correo de la entrevista lleva el enlace a «todo mi proceso»: '
    || exists (select 1 from email_outbox where related_id = (r->>'id')::uuid and kind = 'ext_interview_proposed' and extra_link_path = '/proceso/' || st);

  -- 7) Desde la página de la entrevista se llega a «todo mi proceso»; con un enlace inventado, no
  perform pg_temp.anon();
  out := out || E'\n7 desde el enlace de la entrevista se obtiene el de «todo mi proceso» (y no con uno inventado): '
    || (public_ext_status_path('entrevista', ivtok) = '/proceso/' || st and public_ext_status_path('entrevista', gen_random_uuid()) is null);

  -- 8) Carta esperando aprobación interna: no aparece en la página ni da el enlace
  perform pg_temp.root(); update companies set require_approval = true where id = co;
  perform pg_temp.act(rec); r := ext_offer_send(ext, base);
  perform pg_temp.root(); select token into tok from external_offers where id = (r->>'id')::uuid;
  perform pg_temp.anon(); j := public_ext_status(st);
  out := out || E'\n8 una carta que espera aprobación interna no aparece: ' || (r->>'status' = 'por_aprobar' and j->'offer' = 'null'::jsonb and public_ext_status_path('oferta', tok) is null);

  -- 9) Aprobada y enviada: aparece con su enlace, la etapa pasa a Oferta y el correo lleva «todo mi proceso»
  perform pg_temp.act(own); r2 := ext_offer_approve((r->>'id')::uuid, true);
  perform pg_temp.anon(); j := public_ext_status(st);
  out := out || E'\n9 la carta enviada aparece con su enlace y la etapa pasa a Oferta (paso 4): '
    || (j->'offer'->>'status' = 'enviada' and j->'offer'->>'path' = '/oferta/' || tok and (j->>'step')::int = 4 and public_ext_status_path('oferta', tok) = '/proceso/' || st);
  perform pg_temp.root();
  out := out || E'\n10 el correo de la carta lleva el enlace a «todo mi proceso»: '
    || exists (select 1 from email_outbox where related_id = (r->>'id')::uuid and kind = 'ext_offer_sent' and extra_link_path = '/proceso/' || st);

  -- 11) Acepta: sigue en Oferta con la carta aceptada (aún no contratada); al confirmar la empresa, resultado (paso 5)
  perform pg_temp.anon(); perform public_ext_offer_respond(tok, true, ''); j := public_ext_status(st);
  perform pg_temp.act(own); perform pipeline_move('externo', ext, job, 'contratado'); perform pg_temp.anon();
  out := out || E'\n11 al aceptar queda en Oferta con la carta aceptada; al confirmar el ingreso, resultado contratado/a: '
    || (j->>'stage' = 'oferta' and (j->>'step')::int = 4 and j->'offer'->>'status' = 'aceptada' and public_ext_status(st)->>'stage' = 'contratado' and (public_ext_status(st)->>'step')::int = 5);

  -- 12) Descartado: resultado, sin entrevistas ni cartas
  perform pg_temp.act(own); perform ext_interview_propose(ext2, jsonb_build_object('starts_at', now() + interval '3 days', 'minutes', 30, 'mode', 'online'));
  perform pg_temp.root(); update external_applicants set stage = 'descartado' where id = ext2;
  perform pg_temp.anon(); j := public_ext_status(st2);
  out := out || E'\n12 descartado: muestra el resultado sin entrevista ni carta: ' || (j->>'stage' = 'descartado' and (j->>'step')::int = 5 and j->'interview' = 'null'::jsonb and j->'offer' = 'null'::jsonb);

  -- 13) Cambiar el enlace: solo quien gestiona; el anterior deja de funcionar
  perform pg_temp.act(oth); begin perform ext_status_rotate(ext); a := 'cambió'; exception when others then a := 'negado'; end;
  perform pg_temp.anon(); begin perform ext_status_rotate(ext); a := a || '/cambió'; exception when others then a := a || '/negado'; end;
  perform pg_temp.act(rec); p := ext_status_rotate(ext);
  perform pg_temp.anon();
  out := out || E'\n13 solo el equipo puede cambiar el enlace y el anterior deja de funcionar: '
    || (a = 'negado/negado' and public_ext_status(st) is null and public_ext_status(substr(p, 10)::uuid)->>'first_name' = 'Ana');

  -- 14) Permisos: sin sesión solo las dos funciones públicas
  perform pg_temp.root();
  out := out || E'\n14 permisos: sin sesión solo la página y el enlace desde entrevista/carta; cambiar el enlace exige sesión: '
    || (has_function_privilege('anon', 'public_ext_status(uuid)', 'execute') and has_function_privilege('anon', 'public_ext_status_path(text,uuid)', 'execute')
        and not has_function_privilege('anon', 'ext_status_rotate(uuid)', 'execute') and not has_function_privilege('anon', 'email_outbox_status_link()', 'execute'));
  raise notice '%', out;
  if out ~ ': false' then raise exception 'PRUEBA FALLIDA:%', out; end if;
end $t$;
rollback;
