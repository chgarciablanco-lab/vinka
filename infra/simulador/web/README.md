# Web del simulador (proyecto Vercel `vinka-simulator`)

Misma app de VINKA, compilada con `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` del proyecto `vinka-simulator`
(variables del proyecto Vercel, no del repositorio) y con su propia política de seguridad de contenido: este `vercel.json`
es el de producción con la referencia del simulador (`invhedpvxkjdykyobgon`) en lugar de la de producción, así que el
navegador **no puede** conectarse al Supabase de producción desde esta web.

## Crear el proyecto en Vercel (lo hace Christian: el conector no tiene permiso)

1. Vercel → Add New → Project → importar `chgarciablanco-lab/vinka`.
2. Project Name: `vinka-simulator`. Root Directory: `infra/simulador/web`.
3. Environment Variables: `VITE_SUPABASE_URL` = `https://invhedpvxkjdykyobgon.supabase.co` y `VITE_SUPABASE_ANON_KEY` =
   `sb_publishable_ywKOKj9oH67kLb54eOE7Ew_VT9QCp3c` (clave publicable: está hecha para ir en la web).
4. Deploy. Mientras `infra/simulacion` no esté fusionada en `main`, en Settings → Git hay que poner `infra/simulacion` como rama de producción.

Se regenera con: `node -e` del commit que lo creó (ver historial) si cambia el `vercel.json` de producción.
