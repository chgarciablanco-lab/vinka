-- Verificación de aislamiento del simulador. Debe devolver todas las filas con ok = true antes de cada día de simulación.
-- Si alguna es false, la corrida se detiene y se abre un issue S1. Solo lectura.
with cfg as (select key, value from private.config),
prod as (select 'jifhlhbntcfnvmcpbexo' ref)
select * from (values
  ('la base está marcada como simulador',
     coalesce((select value from cfg where key = 'entorno'), '') = 'simulador'),
  ('ninguna configuración apunta a producción',
     not exists (select 1 from cfg, prod where cfg.value like '%' || prod.ref || '%' or cfg.value ~ '(vinka-alpha|vinka-ats|vinka-empleo)\.vercel\.app')),
  ('las funciones Edge son las del propio simulador',
     coalesce((select value from cfg where key = 'notify_url'), '') like 'https://' || coalesce((select value from cfg where key = 'sim_ref'), '#') || '.supabase.co/%'),
  ('correo en modo prueba: no sale ningún correo',
     coalesce((select value from cfg where key = 'email_mode'), '') = 'prueba'),
  ('sin clave del proveedor de correo',
     not exists (select 1 from cfg where key = 'resend_key')),
  ('IA simulada o sin clave de IA',
     coalesce((select value from cfg where key = 'ai_mode'), '') = 'simulada' and not exists (select 1 from cfg where key = 'anthropic_key')),
  ('ninguna tarea programada menciona producción',
     not exists (select 1 from cron.job, prod where command like '%' || prod.ref || '%')),
  ('ninguna llamada HTTP pendiente o reciente hacia producción',
     not exists (select 1 from net.http_request_queue, prod where url like '%' || prod.ref || '%'))
) t(comprobacion, ok);
