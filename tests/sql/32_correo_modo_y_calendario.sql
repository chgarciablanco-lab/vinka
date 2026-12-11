-- Auditoría 11-12, hallazgos 04 y 12: modo de correo expuesto sin datos sensibles y estricto; identificador de calendario
-- estable para la entrevista sin cuenta (igual al reprogramar). Rollback al final.
begin;
create function pg_temp.act(u uuid) returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true); execute 'set local role authenticated'; end $$;
create function pg_temp.anon() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon'; end $$;
create function pg_temp.root() returns void language plpgsql as $$ begin execute 'reset role'; perform set_config('request.jwt.claims', '{}', true); end $$;
do $t$
declare own uuid := gen_random_uuid(); rec uuid := gen_random_uuid(); oth uuid := gen_random_uuid();
  co uuid; co2 uuid; job uuid; ext uuid; ext2 uuid; r jsonb; r2 jsonb; tok uuid; tok2 uuid; o1 uuid; j jsonb; a text; msg text; n int; t1 uuid; t2 uuid; u1 text; u2 text; out text := '';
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

  -- 1) El modo de correo se expone sin direcciones ni claves; sin modo explícito (o mal escrito) = «sin_configurar»
  update private.config set value = 'demo' where key = 'email_mode';
  perform pg_temp.anon(); a := email_channel(); perform pg_temp.root();
  delete from private.config where key = 'email_mode'; msg := email_channel();
  insert into private.config (key, value) values ('email_mode', 'Real ');
  out := out || E'\n1 modo de correo: demo se informa; ausente o mal escrito = sin_configurar (nunca «real» por defecto): '
    || (a = 'demo' and msg = 'sin_configurar' and email_channel() = 'sin_configurar');

  -- 2) Calendario: proponer y reprogramar la entrevista de la misma persona y vacante mantiene el identificador
  perform pg_temp.act(own); r := ext_interview_propose(ext, jsonb_build_object('starts_at', now() + interval '2 days', 'minutes', 30, 'mode', 'online'));
  perform pg_temp.root(); select token into t1 from external_interviews where id = (r->>'id')::uuid;
  perform pg_temp.act(own); r := ext_interview_propose(ext, jsonb_build_object('starts_at', now() + interval '3 days', 'minutes', 30, 'mode', 'online'));
  perform pg_temp.root(); select token into t2 from external_interviews where id = (r->>'id')::uuid;
  perform pg_temp.anon(); u1 := public_ext_interview(t2)->>'cal_uid'; perform pg_temp.root();
  perform pg_temp.act(own); r := ext_interview_propose(ext2, jsonb_build_object('starts_at', now() + interval '3 days', 'minutes', 30, 'mode', 'online'));
  perform pg_temp.root(); select token into t1 from external_interviews where id = (r->>'id')::uuid; perform pg_temp.anon(); u2 := public_ext_interview(t1)->>'cal_uid'; perform pg_temp.root();
  out := out || E'\n2 calendario: misma persona y vacante = mismo identificador tras reprogramar; otra persona = otro; sin el id interno: '
    || (u1 = 'ext-' || md5(ext::text || '-' || job::text) and u2 <> u1 and u1 not like '%' || ext::text || '%');
  raise notice '%', out;
  if out ~ ': false' then raise exception 'PRUEBA FALLIDA:%', out; end if;
end $t$;
rollback;
