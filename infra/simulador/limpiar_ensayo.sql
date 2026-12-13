-- Borra la cohorte desechable del ensayo del Día 0 (sim/ensayo.cjs) antes de iniciar los 30 días.
-- Solo en el simulador, en una transacción: si algo del ensayo queda vivo o se tocaría algo fuera del ensayo, se revierte todo.
-- NO ejecutar sin autorización expresa de Christian. Los PDF y JSON del ensayo (ensayo-AAAA-MM-DD.*) y sus capturas
-- (evidencias/ensayo/...) se conservan como evidencia; borrarlos, si se quiere, desde el panel de Storage.
begin;
do $l$
declare
  usuarios uuid[];
  empresas uuid[];
  n_journal int;
begin
  if coalesce((select value from private.config where key = 'entorno'), '') <> 'simulador' then
    raise exception 'Solo se ejecuta en el simulador';
  end if;
  if exists (select 1 from sim.runs) then
    raise exception 'La campaña mensual ya tiene corridas: revisar a mano antes de borrar';
  end if;

  -- Identidades del ensayo: correos sim-e901..e999@example.com y empresas con RUT 99000901..99000999 marcadas SIM ENSAYO
  select coalesce(array_agg(id), '{}') into usuarios from auth.users where email ~ '^sim-e9[0-9]{2}@example\.com$';
  select coalesce(array_agg(id), '{}') into empresas from public.companies
   where owner_id = any (usuarios) or (rut ~ '^990009[0-9]{2}-[0-9K]$' and display_name like 'SIM ENSAYO %');
  if exists (select 1 from public.companies where id = any (empresas) and display_name not like 'SIM ENSAYO %') then
    raise exception 'Una empresa a borrar no es del ensayo';
  end if;
  raise notice 'Ensayo: % usuarios, % empresas', cardinality(usuarios), cardinality(empresas);

  -- Fichas, evaluaciones y procesos del ensayo (el resto cae en cascada desde la empresa y el usuario)
  delete from public.evaluations where company_id = any (empresas);
  delete from public.jobs where company_id = any (empresas);
  delete from public.companies where id = any (empresas);
  delete from auth.users where id = any (usuarios);
  delete from sim.journal where sim_day = 0;
  get diagnostics n_journal = row_count;
  raise notice 'Registro del día 0: % filas', n_journal;

  -- Comprobación final: nada del ensayo sigue vivo
  if exists (select 1 from auth.users where email ~ '^sim-e9[0-9]{2}@example\.com$')
     or exists (select 1 from public.companies where display_name like 'SIM ENSAYO %')
     or exists (select 1 from public.jobs where title like '% SIM ENSAYO %')
     or exists (select 1 from public.external_applicants where full_name like '% SIM Prueba p90%')
     or exists (select 1 from sim.journal where sim_day = 0) then
    raise exception 'Quedaron datos del ensayo: se revierte';
  end if;
end $l$;
commit;
