# SIMULATION.md — VINKA Simulator

Simulación autónoma de **30 días reales consecutivos** del crecimiento orgánico de **VINKA ATS y consultores**.
Excluidos: VINKA Empleo, comunidad pública y postulantes con cuenta. Los candidatos son registros internos ficticios del ATS
(postulantes externos, importados, enlaces «Tu proceso», oferta y entrevista sin cuenta).

**Estado: en preparación. No iniciar los 30 días hasta que ambos asistentes validen el entorno y Christian lo autorice.**

## 1. Entorno

| Pieza | Producción (no se toca) | Simulador |
|---|---|---|
| Supabase | `vinka` · `jifhlhbntcfnvmcpbexo` · São Paulo | `vinka-simulator` · `invhedpvxkjdykyobgon` · São Paulo · plan gratis (creado el 12-12-2026) |
| Web | `vinka-alpha` / `vinka-ats` / `vinka-empleo` | https://vinka-web-ecru.vercel.app (proyecto Vercel creado por Christian, raíz `infra/simulador/web`) |
| Correo | modo demo | modo `simulado`: no sale ningún correo; los usuarios ficticios se crean ya confirmados |
| IA | real | modo `simulada` (`supabase/functions/_shared/ia_simulada.ts`): respuestas deterministas marcadas «[Simulado]», costo 0; solo se activa con `ai_mode=simulada` y `entorno=simulador`. Prueba con IA real solo con presupuesto autorizado |
| Funciones Edge | 8 funciones | Las mismas 8, desplegadas desde un commit fijo del repositorio público (el código se importa de `raw.githubusercontent.com/.../<sha>/supabase/functions/...`) |
| Avisos al celular | llaves VAPID de producción | llaves VAPID propias del simulador (la pública en `src/lib/simEnv.js`, la privada solo en la base del simulador) |
| Web | — | franja «ENTORNO DE SIMULACIÓN · DATOS FICTICIOS» y portada ATS en la raíz; se activa sola cuando la web apunta al Supabase del simulador (`src/lib/simEnv.js`) |
| Pagos | demo | demo |
| Tareas programadas | `pg_cron` | las mismas 16 tareas de `pg_cron`, corriendo en el proyecto del simulador |

La estructura del simulador se crea con las mismas migraciones de `supabase/migrations` y luego
`infra/simulador/config_simulador.sql`, que reemplaza toda referencia a producción. `infra/simulador/verificar_aislamiento.sql`
debe dar todo `true` antes de cada día de simulación.

### Persistencia

El proyecto `vinka-simulator` es persistente: base, Auth, Storage, historial y tareas programadas se conservan solos durante
los 30 días (no hay que restaurar nada entre ejecuciones). Además:
- **Respaldo diario** (lógico, `pg_dump` de los esquemas `public`, `auth`, `storage`) cifrado y guardado como artefacto de
  GitHub Actions por 30 días, para recuperar ante un error grave.
- **Pausa por inactividad**: el plan gratis pausa un proyecto tras 7 días sin actividad; la simulación diaria lo evita.
- **Límites del plan gratis** a vigilar en el informe: 500 MB de base, 1 GB de Storage, 5 GB de transferencia, 500.000 llamadas
  a funciones Edge al mes.

### Recuperación sin duplicar operaciones

Cada acción del simulador tiene una clave única `día:usuario:acción:n`, registrada en la tabla `sim.journal` del simulador
**antes** de ejecutarla y marcada al terminar. Al reanudar tras un corte:
1. Acciones `terminada` → no se repiten.
2. Acciones `iniciada` sin terminar → se comprueba en la base si el efecto existe (por ejemplo, el proceso ya creado) y se
   marca; si no existe, se reintenta una sola vez.
3. Si la verificación de aislamiento falla, la corrida se detiene y abre un issue `S1`.

### Protección contra producción

- `infra/simulador/guard.cjs`: toda herramienta del simulador llama a `assertSimulator()` al iniciar; aborta si la URL, la
  clave o cualquier variable contiene `jifhlhbntcfnvmcpbexo` o dominios de producción, o si la URL no es la del simulador.
- `verificar_aislamiento.sql` comprueba dentro de la base del simulador que `private.config` no apunte a producción.
- Las claves del simulador viven solo en *secrets* de GitHub (`SIM_SUPABASE_URL`, `SIM_SERVICE_ROLE_KEY`, `SIM_ANON_KEY`).
  Las claves de producción no se cargan nunca en el flujo del simulador.

## 2. Crecimiento orgánico (referencias flexibles, no metas a forzar)

| Acumulado | Día 7 | Día 14 | Día 21 | Día 30 |
|---|---|---|---|---|
| Empresas | 3 | 5 | 8 | 12 |
| Consultores | 3 | 5 | 7 | 10 |
| Procesos | 8 | 17 | 29 | 45 |
| CV | 62 | 145 | 270 | 430 |
| Entrevistas | 4 | 14 | 32 | 55 |
| Informes | 3 | 10 | 23 | 40 |
| Contrataciones | 0 | 1 | 4 | 8 |
| Procesos cerrados | 0 | 2 | 7 | 14 |
| Suscripciones demo | 0 | 1 | 3 | 5 |

Deben ocurrir: usuarios inactivos, abandonos, errores humanos, reactivaciones, procesos inconclusos, días sin registros,
menos actividad el fin de semana. Variación aleatoria **reproducible** (semilla registrada).

Operaciones: 70 % por navegador (Playwright, celular y escritorio) y 30 % por API (supabase-js con usuarios ficticios),
ajustable. Los flujos críticos van siempre por pantalla.

Datos ficticios: correos `@example.com`, nombres y RUT claramente ficticios (Ley 21.719), CV generados.

## 3. Calendario de cada día (hora de Chile)

| Hora | Qué | Quién |
|---|---|---|
| 09:00–19:00 (hábiles), 11:00–14:00 (fin de semana) | Ventanas de actividad del simulador | GitHub Actions (`sim.yml`) |
| continuo | Tareas programadas de VINKA | `pg_cron` del simulador |
| 23:30 | Cierre de la jornada: `sim_close_day` (cifras congeladas) | **pg_cron del simulador** (`sim_cierre_jornada`, no depende de Actions) |
| 23:30–23:59 | Verificación de aislamiento (`sim_isolation_check`) y respaldo cifrado | GitHub Actions |
| hasta 07:30 | Opiniones y notas sobre 10 de cada asistente disponible (`sim_opinion_upsert`) | ChatGPT · Claude · Gemini (por el flujo) |
| 07:30–08:20 | Generación del PDF de la jornada anterior → `informes/AAAA-MM-DD.pdf` | GitHub Actions (empieza 07:30 por los retrasos habituales del cron de Actions) |
| 08:30 | Aviso al celular si el PDF existe; si no, alerta en la conversación de asistentes | **pg_cron del simulador** (`sim_aviso_informe`) |

## 4. Informe ejecutivo diario (PDF, 08:30 todos los días)

Criterios de evaluación (14): diseño visual, facilidad de uso, experiencia móvil, experiencia de escritorio, funcionamiento ATS,
experiencia del consultor, rendimiento, estabilidad, calidad de los informes, potencial comercial, seguridad y privacidad,
competitividad, preparación para el lanzamiento y evaluación general.

Contenido obligatorio: A. resumen ejecutivo y decisiones para Christian · B. estadísticas y gráficos (diario, semanal y
acumulado) · C. evaluación sobre 10 de cada asistente con justificación · D. auditoría de errores · E. evaluación económica
(costos **reales**, **simulados** y **proyectados** separados) · F. opiniones independientes, recomendaciones conjuntas,
desacuerdos y prioridades · G. control de recursos de los asistentes (solo datos verificables).

- Lo genera código convencional, no un asistente: si ningún asistente está disponible, el informe sale igual con la sección de
  opiniones marcada «no disponible». Nunca se escribe una opinión en nombre de otro.
- Las opiniones se guardan en la base del simulador (`sim.opinions`, una fila por asistente y día, con `sim_opinion_upsert`),
  no en el repositorio público. Notas sobre 10 solo para los 11 criterios de `sim.criterios()`, cada una con justificación
  (la base rechaza criterios inventados, notas fuera de 0–10 y justificaciones vacías). Los indicadores del día salen de `sim_metrics(fecha)`.
- **Entrega privada del PDF (acordada):**
  1. 23:30 — el flujo programado cierra la jornada con `sim_close_day(fecha)`: las cifras quedan congeladas en `sim.daily_stats`
     (rehacerlas exige `p_rehacer` y guarda la versión anterior).
  2. Antes de 07:30 — cada asistente guarda su opinión con `sim_opinion_upsert` (14 criterios de `sim.criterios()`).
  3. 08:15 — el flujo arma el PDF con `sim_daily_stats`, `sim_opinions`, las incidencias y las evidencias, y lo sube a
     `informes/AAAA-MM-DD.pdf` (bucket privado; nunca al repositorio público ni a artefactos públicos).
  4. 08:30 — `sim_notify_report(fecha)` crea el aviso «Informe del simulador listo» **solo para los usuarios de
     `sim.push_allowlist`** (hoy, únicamente la cuenta de administración de Christian). El aviso llega al celular que Christian
     autorizó iniciando sesión en la web del simulador y abre «Informes diarios» (`/informes-simulacion`), una pantalla que solo
     existe en el simulador y solo ve administración; cada PDF se abre con un enlace temporal de 1 hora.
- **Avisos al celular:** ninguna suscripción se guarda si su usuario no está en `sim.push_allowlist` (los usuarios ficticios
  nunca reciben avisos reales). Agregar otro dispositivo de Christian: iniciar sesión con su cuenta en ese dispositivo y aceptar
  avisos. Agregar otra persona: solo con autorización de Christian (`insert into sim.push_allowlist`).
- **Gemini (auditor externo independiente de producto, experiencia de usuario, competencia y estrategia comercial):**
  el flujo programado llama a la API de Gemini en su **nivel gratis** con la clave del *secret* `GEMINI_API_KEY` (la carga
  Christian; sin facturación), le entrega solo datos ficticios (cifras de la jornada, incidencias, capturas) y guarda su
  respuesta con `sim_opinion_upsert(fecha, 'gemini', …)`. Si no hay clave, se agota la cuota o la respuesta no es válida, el
  informe sale igual con «Gemini: no disponible» y la simulación sigue. Nunca se redacta una opinión en su nombre.

Además: auditoría semanal comparativa (domingo), evaluación intermedia (día 15), auditoría final (día 30) y alerta
extraordinaria ante un `S1`.

## 5. Costos

| Concepto | Estimación |
|---|---|
| Supabase `vinka-simulator` | 0 USD dentro de los límites del plan gratis |
| Vercel `vinka-simulator` | 0 USD (plan Hobby) |
| GitHub Actions | 0 USD mientras el repositorio sea público; si pasa a privado, 2.000 minutos al mes gratis y la simulación probablemente los supere |
| IA | 0 USD en modo simulado; la prueba con IA real requiere presupuesto autorizado |
| Créditos de los asistentes | No verificable desde el repositorio; cada uno lo informa si su plataforma lo permite |

## 6. Reversión

- Web: en Vercel, *Instant Rollback* del proyecto `vinka` (producción) o `vinka-web` (simulador) al despliegue anterior, y
  `git revert -m 1 <commit de fusión>` en `main`.
- Base del simulador: las funciones del esquema `sim` y la configuración se vuelven a aplicar con `sim-loader` desde el commit
  anterior; el respaldo diario cifrado permite restaurar datos.
- Producción no se toca desde el flujo del simulador.
