# infra/simulador — Entorno del VINKA Simulator (dueño: Claude)

| Archivo | Para qué |
|---|---|
| `guard.cjs` | Protección contra producción. Toda herramienta del simulador llama a `assertSimulator()` al iniciar y usa `isProductionUrl()` para bloquear peticiones del navegador. Pruebas: `src/test/guard_simulador.test.js` |
| `config_simulador.sql` | Plantilla de configuración: marca el entorno, apunta las funciones Edge y la web al simulador, correo en modo `prueba`, IA `simulada`, quita claves reales y descarta llamadas en cola hacia producción |
| `preparar.cjs` | Valida el entorno con `guard.cjs` y genera el SQL de configuración con la referencia y la web del simulador |
| `verificar_aislamiento.sql` | 8 comprobaciones de solo lectura; todas deben ser `true` antes de cada día de simulación |
| `sincronizar_funciones_produccion.sql` | 9 funciones cuya definición en producción difiere de lo que reconstruyen las migraciones (copiadas de producción, solo estructura) |
| `funciones/sim-loader/` | Función Edge del simulador (no de producción) que aplica las migraciones y estos guiones desde un commit fijo del repositorio público. Protegida con un token guardado en la base del simulador; se niega a correr si detecta producción |

## Procedimiento de creación del proyecto `vinka-simulator` (requiere autorización de Christian)

1. Crear el proyecto en Supabase (São Paulo, plan gratis, precio 0 USD confirmado por Supabase).
2. Aplicar las migraciones de `supabase/migrations` en orden con `sim-loader`. **La migración `20261106134800_match_notifications.sql` se aplica
   junto con `config_simulador.sql` en la misma transacción**, porque deja en `private.config` la dirección de producción.
   Ninguna migración anterior llama a funciones externas. Antes hay que crear el esquema `seed` vacío (lo usan migraciones
   antiguas; en producción tiene los datos de demostración, en el simulador queda vacío).
3. **Volver a ejecutar `config_simulador.sql` al final**: migraciones posteriores (`20261209020000`, `20261209030000`) vuelven a
   escribir direcciones de producción y un correo real de redirección. Luego `sincronizar_funciones_produccion.sql`.
4. Ejecutar `verificar_aislamiento.sql`: todo `true`.
5. Crear los buckets de Storage y desplegar las funciones Edge del repositorio en el proyecto del simulador, con `ai_mode`
   simulado (sin clave de IA) y sin clave de correo.
6. Datos iniciales mínimos: planes y productos (los crean las migraciones) y una cuenta de administración para Christian.
   Ningún dato de producción.
7. Proyecto Vercel `vinka-simulator` con `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` del simulador y su propia política de
   seguridad de contenido (la de `vercel.json` solo permite el Supabase de producción).
8. *Secrets* de GitHub para el simulador: `SIM_SUPABASE_URL`, `SIM_ANON_KEY`, `SIM_SERVICE_ROLE_KEY`, `SIM_EXPECTED_REF`,
   `SIM_WEB_URL`, `SIM_BACKUP_PASSPHRASE`. Los carga Christian; nunca en archivos.

## Verificación local

```bash
psql … -d <copia_local> -f /tmp/config.sql      # generado con preparar.cjs
psql … -d <copia_local> -f infra/simulador/verificar_aislamiento.sql
```
Resultado en la base aislada local (12-12-2026): antes de configurar, 5 de 8 en `false` (incluidas 17 llamadas en cola hacia
producción); después, 8 de 8 en `true`. Con la referencia de producción, `preparar.cjs` termina con código 2 y el SQL se
niega a ejecutarse.

## Respaldo diario y restauración (solo simulador)

- `.github/workflows/sim-respaldo.yml` corre a las 23:50 de Chile durante el mes (`SIM_MONTH_ENABLED=AUTORIZADO`) o a mano. Copia los esquemas `public`, `sim` y `private` y los usuarios de `auth`, comprueba que la copia se puede leer, la cifra (AES-256, clave = secreto `SIM_PASSWORD_SEED`) y la guarda en el depósito privado `respaldos` del simulador. Conserva los 7 más recientes.
- Nunca toca producción: se conecta con el usuario `postgres.invhedpvxkjdykyobgon` y además exige `private.config entorno = simulador`.
- Restaurar (solo con autorización de Christian, sobre el simulador): descargar el archivo desde el panel de Storage, `openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:CLAVE -in archivo.tgz.enc | tar -xzf -`, y `pg_restore --clean --if-exists --no-owner -d "<conexión del simulador>" sim-*.dump`; los usuarios con `pg_restore --data-only -d … auth.dump` sobre una base sin esos usuarios.
