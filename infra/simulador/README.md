# infra/simulador — Entorno del VINKA Simulator (dueño: Claude)

| Archivo | Para qué |
|---|---|
| `guard.cjs` | Protección contra producción. Toda herramienta del simulador llama a `assertSimulator()` al iniciar y usa `isProductionUrl()` para bloquear peticiones del navegador. Pruebas: `src/test/guard_simulador.test.js` |
| `config_simulador.sql` | Plantilla de configuración: marca el entorno, apunta las funciones Edge y la web al simulador, correo en modo `prueba`, IA `simulada`, quita claves reales y descarta llamadas en cola hacia producción |
| `preparar.cjs` | Valida el entorno con `guard.cjs` y genera el SQL de configuración con la referencia y la web del simulador |
| `verificar_aislamiento.sql` | 8 comprobaciones de solo lectura; todas deben ser `true` antes de cada día de simulación |

## Procedimiento de creación del proyecto `vinka-simulator` (requiere autorización de Christian)

1. Crear el proyecto en Supabase (São Paulo, plan gratis, precio 0 USD confirmado por Supabase).
2. Aplicar las migraciones de `supabase/migrations` en orden. **La migración `20261106134800_match_notifications.sql` se aplica
   junto con `config_simulador.sql` en la misma transacción**, porque deja en `private.config` la dirección de producción.
   Ninguna migración anterior llama a funciones externas.
3. Ejecutar `verificar_aislamiento.sql`: todo `true`.
4. Crear los buckets de Storage y desplegar las funciones Edge del repositorio en el proyecto del simulador, con `ai_mode`
   simulado (sin clave de IA) y sin clave de correo.
5. Datos iniciales mínimos: planes y productos (los crean las migraciones) y una cuenta de administración para Christian.
   Ningún dato de producción.
6. Proyecto Vercel `vinka-simulator` con `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` del simulador y su propia política de
   seguridad de contenido (la de `vercel.json` solo permite el Supabase de producción).
7. *Secrets* de GitHub para el simulador: `SIM_SUPABASE_URL`, `SIM_ANON_KEY`, `SIM_SERVICE_ROLE_KEY`, `SIM_EXPECTED_REF`,
   `SIM_WEB_URL`, `SIM_BACKUP_PASSPHRASE`. Los carga Christian; nunca en archivos.

## Verificación local

```bash
psql … -d <copia_local> -f /tmp/config.sql      # generado con preparar.cjs
psql … -d <copia_local> -f infra/simulador/verificar_aislamiento.sql
```
Resultado en la base aislada local (12-12-2026): antes de configurar, 5 de 8 en `false` (incluidas 17 llamadas en cola hacia
producción); después, 8 de 8 en `true`. Con la referencia de producción, `preparar.cjs` termina con código 2 y el SQL se
niega a ejecutarse.
