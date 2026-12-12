# Web del simulador (proyecto Vercel `vinka-simulator`)

Misma app de VINKA, compilada con `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` del proyecto `vinka-simulator`
(variables del proyecto Vercel, no del repositorio) y con su propia política de seguridad de contenido: este `vercel.json`
es el de producción con la referencia del simulador (`invhedpvxkjdykyobgon`) en lugar de la de producción, así que el
navegador **no puede** conectarse al Supabase de producción desde esta web.

Se regenera con: `node -e` del commit que lo creó (ver historial) si cambia el `vercel.json` de producción.
