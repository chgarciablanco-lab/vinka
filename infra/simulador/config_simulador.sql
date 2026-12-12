-- Configuración del proyecto vinka-simulator. Se ejecuta UNA vez después de aplicar todas las migraciones de
-- supabase/migrations, y de nuevo tras cada migración nueva que toque private.config.
-- Reemplaza toda referencia a producción que las migraciones dejan en private.config (la migración
-- 20261106134800_match_notifications.sql inserta la dirección de la función de avisos de producción).
-- Plantilla: preparar.cjs reemplaza __SIM_REF__ y __SIM_APP_URL__ y se niega a continuar si son de producción.
do $cfg$
declare ref text := '__SIM_REF__'; app text := '__SIM_APP_URL__';
begin
  if ref = 'jifhlhbntcfnvmcpbexo' or ref like '\_\_%' or ref !~ '^[a-z]{20}$' then
    raise exception 'Referencia de proyecto no válida para el simulador: %', ref;
  end if;
  if app ~ '(vinka-alpha|vinka-ats|vinka-empleo)\.vercel\.app' or app like '\_\_%' then
    raise exception 'La dirección web del simulador no puede ser la de producción: %', app;
  end if;

  -- Marca de entorno: la leen verificar_aislamiento.sql y las herramientas del simulador
  insert into private.config (key, value) values ('entorno', 'simulador'), ('sim_ref', ref)
  on conflict (key) do update set value = excluded.value;

  -- Funciones Edge del propio simulador (classify y cleanup-files se derivan de esta dirección)
  insert into private.config (key, value) values
    ('notify_url', 'https://' || ref || '.supabase.co/functions/v1/notify-match'),
    ('notify_secret', replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
    ('app_url', app), ('app_url_company', app), ('app_url_candidate', app),
    -- Correo: «prueba» = no se envía ningún correo (queda registrado como simulado)
    ('email_mode', 'prueba'),
    -- IA: respuestas simuladas, costo 0 (las funciones Edge leen ai_mode; la prueba con IA real requiere autorización)
    ('ai_mode', 'simulada'),
    ('ai_daily_limit', '200')
  on conflict (key) do update set value = excluded.value;

  -- Sin claves de proveedores reales ni direcciones de producción
  delete from private.config where key in ('anthropic_key', 'resend_key', 'email_redirect_to', 'email_sample_to', 'email_from',
    'vapid_private', 'vapid_public');
  -- Llamadas HTTP que alguna migración haya dejado en cola hacia producción: se descartan antes de que salgan
  -- (pg_net solo procesa lo confirmado; por eso este archivo se aplica en la MISMA transacción que la migración
  -- 20261106134800_match_notifications.sql, ver infra/simulador/README.md)
  delete from net.http_request_queue where url like '%jifhlhbntcfnvmcpbexo%';
end $cfg$;
-- Nota: las llaves VAPID del simulador (avisos al celular de Christian) se generan aparte y se cargan con
-- insert into private.config ... sin pasar por el repositorio.
