-- Auditoría 10-12, hallazgo 4: «Marcar todos como leídos» alcanza a todos los avisos pendientes (también los que quedan
-- fuera de la primera página de 60), no toca los mensajes de chat ni los avisos de otras personas. Rollback al final.
begin;
create function pg_temp.act(u uuid) returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true); execute 'set local role authenticated'; end $$;
create function pg_temp.root() returns void language plpgsql as $$ begin execute 'reset role'; perform set_config('request.jwt.claims', '{}', true); end $$;
do $t$
declare u uuid := gen_random_uuid(); o uuid := gen_random_uuid(); n int; v int; out text := '';
begin
  insert into auth.users (id, email, raw_user_meta_data) values (u, 'avisos@prueba.test', '{"first_name":"Ana","last_name":"Avisos"}'), (o, 'otra@prueba.test', '{"first_name":"Otra","last_name":"Persona"}');
  insert into notifications (user_id, kind, title, body, url, created_at)
    select u, 'stage_entrevista', 'Aviso ' || g, 'Cuerpo', '/', now() - make_interval(mins => g) from generate_series(1, 70) g;
  insert into notifications (user_id, kind, title, body, url) select u, 'message', 'Mensaje ' || g, 'Hola', '/chats' from generate_series(1, 3) g;
  insert into notifications (user_id, kind, title, body, url) values (o, 'stage_entrevista', 'De otra persona', 'x', '/');

  perform pg_temp.act(u);
  select count(*) into n from (select 1 from notifications where kind <> 'message' order by created_at desc limit 60) p;
  select count(*) into v from notifications where read_at is null and kind <> 'message';
  out := out || E'\n1 hay 70 avisos pendientes y la primera página muestra 60 (10 quedan fuera): ' || (n = 60 and v = 70);

  v := mark_all_notices_read();
  out := out || E'\n2 marcar todos marca los 70 (incluidos los de fuera de la primera página): '
    || (v = 70 and not exists (select 1 from notifications where read_at is null and kind <> 'message'));
  out := out || E'\n3 los mensajes de chat siguen sin leer (se leen en Chats): ' || ((select count(*) from notifications where kind = 'message' and read_at is null) = 3);
  perform pg_temp.root();
  out := out || E'\n4 no toca avisos de otras personas: ' || exists (select 1 from notifications where user_id = o and read_at is null);
  out := out || E'\n5 sin sesión no se puede usar: ' || not has_function_privilege('anon', 'mark_all_notices_read()', 'execute');
  raise notice '%', out;
  if out ~ ': false' then raise exception 'PRUEBA FALLIDA:%', out; end if;
end $t$;
rollback;
