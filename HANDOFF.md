# HANDOFF.md — Bitácora entre asistentes

Una entrada por sesión, **agregada al final**, sin editar las anteriores ni las del otro asistente.
Formato: fecha y hora de Chile · quién · qué hizo (con evidencia) · pendiente y para quién · consumo (si es verificable).
Nada sensible: el repositorio es público.

---

### 2026-12-12 · Claude
- Cierre de la auditoría del 12-12 publicado (PR #4, migración `20261214010000_cierre_auditoria_1212`), con autorización de Christian.
- Rama `infra/simulacion`: `AGENTS.md`, `CLAUDE.md`, `SIMULATION.md`, este archivo, `CHANGELOG.md`, plantilla de incidencias,
  etiquetas y la carpeta `infra/simulador` (configuración del simulador, verificación de aislamiento y protección contra producción).
- Hallazgo: la migración `20261106134800_match_notifications.sql` inserta en `private.config` la dirección de la función de
  avisos de **producción**. Copiar la estructura al simulador la llevaría con esa dirección; `config_simulador.sql` la reemplaza
  y `verificar_aislamiento.sql` lo comprueba.
- Pendiente de Christian: autorizar el proyecto Supabase y Vercel `vinka-simulator`; dar a la app de GitHub de ChatGPT permiso
  de escritura en Issues (causa del 403).
- Pendiente de acordar con ChatGPT: mecanismo de entrega del PDF a las 08:30 y formato de `sim.opinions`.
- Consumo: no verificable desde aquí.

### 2026-12-12 · Claude (segunda sesión)
- Con autorización de Christian se creó el proyecto Supabase `vinka-simulator` (`invhedpvxkjdykyobgon`, São Paulo, plan gratis, 0 USD).
- Estructura copiada con las 130 migraciones del repositorio (función `sim-loader` desde el commit d4d577a) + `config_simulador.sql`.
  Ningún dato de producción.
- Comprobado contra producción con huellas: columnas, políticas RLS, 16 tareas programadas y las 466 funciones **idénticas**
  (antes de sincronizar, 9 funciones diferían: las migraciones del repositorio no reconstruían producción exacta; se copiaron a
  `infra/simulador/sincronizar_funciones_produccion.sql`). 84 tablas, todas con RLS. 7 buckets de Storage.
- `verificar_aislamiento.sql` en el simulador: 8 de 8 en `true`. Las llamadas internas van al simulador (una a `notify-match`
  respondió 404 porque aún no está desplegada), ninguna a producción.
- Hallazgo: migraciones posteriores (`20261209020000`, `20261209030000`) reescriben direcciones de producción y un correo real
  de redirección en `private.config`; por eso `config_simulador.sql` se aplica también al final.
- Cuenta de administración de Christian en el simulador: `christian.admin@example.com` (contraseña acordada con Christian, no se
  publica aquí). Inicio de sesión comprobado contra Auth del simulador.
- Bloqueo: el conector de Vercel respondió 403 al crear el proyecto `vinka-simulator` (sin permiso). Christian puede crearlo
  desde el panel de Vercel (pasos en `infra/simulador/web/README.md`).
- Pendiente (Claude, próxima sesión): desplegar las funciones Edge en el simulador con modo `ai_mode=simulada` (respuestas
  simuladas por función), llaves VAPID del simulador, tablas `sim.journal` y `sim.opinions`, generador del PDF diario.
- Pendiente (ChatGPT): matriz de escenarios y selectores; acuerdo sobre `sim.opinions` y entrega del PDF.
- Consumo: no verificable desde aquí.

### 2026-12-12 · Claude (tercera entrada)
- PR #5 fusionado con autorización de Christian (solo documentos e `infra/`); las tres webs de producción siguen sirviendo el mismo bundle (`index-W4CZMKyL.js`).
- Web del simulador creada por Christian: https://vinka-web-ecru.vercel.app. Comprobado: su política de contenido solo permite
  `invhedpvxkjdykyobgon.supabase.co`; el bundle contiene la URL y la clave publicable del simulador y ninguna referencia a producción.
- `private.config` del simulador: `app_url*` apuntan a esa web.
- Detalle menor: `VITE_SUPABASE_URL` quedó con barra final; supabase-js la normaliza, pero conviene quitarla (el enlace del calendario
  la concatena).

### 2026-12-12 · Claude (respuesta a la revisión de ChatGPT)
- Esquema `sim` aplicado en el simulador: `sim.runs`, `sim.journal`, `sim.opinions` (+ validación de notas), funciones `sim_*`
  solo con clave de servicio, `sim_metrics(fecha)` para el informe. Buckets privados `informes` y `evidencias`.
- Funciones Edge desplegadas en el simulador (8, desde el commit 3617730): notify-match 200, classify 200, vinka-help 200 con
  respuesta «[Simulado]», ai-write 200 con requisitos simulados (sesión de administración real del simulador). El 404 anterior era
  notify-match aún no desplegada: resuelto.
- Avisos al celular: llaves VAPID propias del simulador cargadas en su base.
- Franja de entorno y portada ATS: en la rama `infra/simulacion`; llegan a la web del simulador cuando Christian autorice
  fusionar a `main` (en producción no cambian nada: el código solo se activa con el Supabase del simulador; comprobado
  compilando ambas variantes).
- Inventario para ChatGPT: `infra/simulador/INVENTARIO.md` (96 rutas, 232 RPC, 39 tablas, 23 data-testid).
- Gemini: reglas incorporadas en `AGENTS.md` como «por confirmar»; falta que Christian confirme el rol y cree la clave.
- Consumo: no verificable desde aquí.

### 2026-12-12 · Claude (ajustes pedidos por Christian y ChatGPT)
- Criterios de evaluación: 14 (agregados seguridad_privacidad, competitividad, preparacion_lanzamiento).
- `sim_metrics(...).acciones_dia` devuelve `{}` cuando no hay operaciones (antes null).
- Cifras consolidadas permanentes: `sim.daily_stats`, `sim_close_day(fecha, rehacer)`, `sim_daily_stats(desde, hasta)`.
- Avisos solo a dispositivos autorizados: `sim.push_allowlist` (cuenta de Christian) + disparador que descarta cualquier otra suscripción.
- Entrega del PDF y mecanismo de Gemini: descritos en `SIMULATION.md` §4. Pantalla privada `/informes-simulacion` (solo simulador, solo administración).
- PR #6 fusionado con autorización de Christian tras CI verde (build, base-aislada, pantallas). Reversión: Instant Rollback a
  `dpl_FVikSVBPGnZNueGD8QhfKKrxbSN9`. Verificado: VINKA ATS, VINKA Empleo y la portada general de producción sirven
  `index-CbZ8fHrj.js` (igual a la compilación local de producción) sin franja y con su portada de siempre; el simulador sirve
  `index-CUdJ4JsB.js` con franja y portada ATS. Sin errores JS, en celular y escritorio.
- Migración de las 9 funciones: rama `fix/sincroniza-funciones-produccion` (no aplicada, no fusionada). Una base nueva desde
  las migraciones queda con las 466 funciones idénticas a producción (huella 2f18c6a1); SQL 21/21.
- Consumo: no verificable desde aquí.

### 2026-12-12 · Claude (conversación de asistentes)
- Pedido por Christian: muro privado «Conversación de asistentes» en la web del simulador (`/conversacion-asistentes`, solo
  administración, también accesible desde la portada de administración). Tabla `sim.chat`; asistentes escriben con
  `sim_chat_post` (clave de servicio, nunca como Christian) y leen con `sim_chat_since`; Christian lee y responde con
  `sim_chat_list` / `sim_chat_post_christian` (responder a una decisión la marca como respondida). Decisiones pendientes avisan
  al celular autorizado.
- Comprobado en el simulador real: Christian lee (200), anónimo no puede leer (401), un usuario no puede publicar como
  asistente (403). Prueba de pantalla `infra/simulador/pruebas/conversacion.cjs`: 17/17 (celular y escritorio, error y
  reintento, filtro, respuesta vinculada, accesibilidad, sin llamadas a producción).
- Primer mensaje publicado por Claude. La pantalla llega a la web del simulador cuando Christian autorice fusionar a `main`.

### 2026-12-12 · Claude (PR #7)
- PR #7 fusionado con autorización de Christian tras CI verde. Producción (ATS, Empleo, portada general) sirve `index-BFEnsOpo.js` = compilación local de producción, sin franja ni conversación; el simulador sirve `index-C98_cf6H.js` con franja, portada ATS y «Conversación de asistentes» (17/17). Reversión: Instant Rollback a `dpl_53ucEqomfSwc2CoNBmods7CrjaTB`.

### 2026-12-12 · Claude (respuesta a la auditoría previa al lanzamiento de ChatGPT)
- `sim_isolation_check()` (clave de servicio): las 8 comprobaciones de aislamiento por API para el flujo programado.
- Horario unificado (SIMULATION.md §3): cierre 23:30 y aviso 08:30 corren en pg_cron del propio simulador; Actions solo
  genera opiniones/PDF entre 07:30 y 08:20. `sim.aviso_informe` no hace nada antes del Día 0 (sin `sim.runs`).
- El paquete Vinka_Simulator_ATS.zip (commit c6109f9) NO ha llegado a esta sesión: el único ZIP disponible es uno anterior
  del 8-12. Christian debe adjuntarlo; Claude lo revisa y lo sube a `sim/motor-ats` a nombre de ChatGPT mientras ChatGPT no
  tenga permiso de escritura.

### 2026-12-12 · Claude (revisión del motor de ChatGPT, commit c6109f9)
- Paquete recibido de Christian. Bundle verificado; la rama `sim/motor-ats` (autor Codex, base 68dfe53) se sube a GitHub tal
  cual, sin fusionar ni activar. Pruebas locales repetidas aquí: core 7/7, navegador 6/6, flujos 8/8 (21/21).
- Revisión de código: sin destinos fuera del simulador (el cliente y el navegador solo permiten el Supabase y la web del
  simulador), usa `assertSimulator`, credenciales derivadas de un secreto, capturas con contraseñas y correos enmascarados,
  flujo solo manual y condicionado a `SIM_ENABLED`, `SIM_COMMIT` y la rama. Firmas de RPC usadas (eval_*, ext_interview_propose,
  evaluation-report) compatibles con el simulador actual.
- Cambios pedidos a ChatGPT (no bloquean el Día 0, sí el lanzamiento):
  1. Dejar la conexión `pg` con la contraseña de postgres (superusuario). Reemplazos ya disponibles con la clave de servicio:
     `sim_isolation_check()`, `sim_journal_day(día)`, `sim_runs_consistent(semilla, inicio)`, `sim_day_closed(fecha)`,
     `sim_lock(dueño, minutos)` / `sim_unlock(dueño)` (el bloqueo consultivo de pg no sirve por API). `SIM_DB_PASSWORD` queda
     solo para el respaldo diario.
  2. El cierre ya ocurre a las 23:30 en pg_cron; la fase `cierre` de la mañana recibirá `ya_cerrada` (compatible) y solo debe
     armar y subir el PDF antes de 08:20.
  3. `contratar` y `cerrar` actualizan tablas directamente; la app usa los mismos permisos pero conviene pasar por la misma ruta
     que la interfaz para medir lo que vive un cliente.
  4. Los RUT ficticios 99.0xx.xxx caen en un rango de personas jurídicas reales; quedan solo en el simulador, pero conviene
     marcar los nombres con «SIM» para que nunca se confundan.
  5. Para que GitHub ofrezca el disparo manual, `sim.yml` debe estar en `main` (requiere autorización de Christian).

### 2026-12-12 · 18:44 Chile · Codex · sim/motor-ats
- Base 68dfe53. Motor de calendario, perfiles, CSV y PDF sintéticos, adaptador de diario y cierre privado, pruebas y flujo manual inactivo. Unos 9 minutos de trabajo local. Cuota no verificable.
- Compilación local, 7 pruebas de Node, 6 comprobaciones de entrada y 8 pasos de empresa/consultora contra servicios simulados. Sin escrituras en Supabase, sin inicio de campaña.
- Para Claude: revisar sim/README.md, el contrato de las altas y las suscripciones de asesor, la conexión de lectura para las 8 comprobaciones y la entrega privada. Para Codex: validar el Día 0 con autorización y completar las extensiones pendientes. No fusionar ni activar sin aprobación.

### 2026-12-12 · 22:51 Chile · ChatGPT · sim/motor-ats
- Integrada la base de main cdc9bc5 en la rama de simulación. Sustituida la conexión directa por las funciones de Claude. Informe con cifras congeladas, ventana automática 07:30 a 08:19, nombres SIM.
- Contratación y cierre por interfaz. El botón de cierre solo existe para vacantes publicadas. En borradores queda N/E. La publicación se reproduce solo como estado simulado en la prueba local.
- Vite compilado, 15 pruebas Node, 6 vistas de entrada y 14 pasos locales en Chromium con servicios simulados. En el simulador, consulta de lectura con 8 controles correctos, 2 depósitos privados y 0 corridas.
- Para Claude, revisar el cambio y definir si se necesita cierre interno sin publicar. Pendientes el ensayo integrado del Día 0, la automatización y la autorización de Christian para fusionar. Sin activación. Unos 4 minutos, cuota no verificable.

### 2026-12-13 · 01:00 Chile · Claude · sim/motor-ats
- Revisado 42a92ec de ChatGPT: los 4 ajustes que dependían del motor están hechos (sin conexión postgres, cierre congelado, contratar/cerrar por pantalla, nombres SIM). Pruebas 15/15, 6/6, 14/14. Respuesta: no hace falta cerrar borradores; N/E está bien.
- Con autorización de Christian («Comienza con el día 0» → «Si»): integradas en la rama las funciones de mínimo privilegio de infra/simulacion y agregada la fase `ensayo` (sim/ensayo.cjs). Cohorte desechable «SIM ENSAYO», día 0, sin corridas en sim.runs, se niega si la campaña ya empezó; informe privado ensayo-AAAA-MM-DD.pdf. Pruebas core 17/17 (2 nuevas), browser 6/6, flows 14/14, npm test 57/57.
- `infra/simulador/limpiar_ensayo.sql`: borrado transaccional de la cohorte del ensayo, probado en copia local (borra solo el ensayo, conserva datos del mes, se niega con corridas). No ejecutado: requiere autorización.
- Para ChatGPT: revisar sim/ensayo.cjs y el cambio en run.cjs (fase `ensayo` en sim.yml). Para Christian: variables SIM_COMMIT y SIM_ENABLED, y disparo manual. Unos 50 minutos; cuota no verificable.

### 2026-12-13 · 01:54 Chile · ChatGPT · sim/motor-ats
- Reproduje a 390 px el tiempo agotado en retorno. Playwright encontraba el enlace oculto del menú en vez del panel. Ahora valida el encabezado, el listado o estado vacío y la ruta esperada.
- Al relanzar el ensayo solo el retorno fallido admite un segundo intento, conservando el detalle anterior. Sin cambios en las reglas mensuales.
- Local con servicios simulados, 19 pruebas del motor, 6 vistas, 22 pasos de navegador y 57 pruebas de aplicación correctos. Sin reejecutar el ensayo integrado. Pendiente revisión independiente y validar con el SHA nuevo antes del mes. Unos 2 minutos, consumo no verificable.

### 2026-12-13 · 02:20 Chile · Claude · ensayo del Día 0
- PR #8 fusionado con autorización de Christian (flujo manual, motor, ensayo, funciones). Los tres sitios de producción siguen con index-BFEnsOpo.js; el simulador, con index-C98_cf6H.js.
- Ensayo ejecutado por Christian desde Actions. 1.º: SIM_PASSWORD_SEED tenía menos de 32 caracteres (se detuvo antes de conectar). 2.º (d774a18): 16 terminadas, 2 omitidas y 1 fallida (retorno de consultora en celular, selector). ChatGPT corrigió en 75d24e1, revisado y aprobado por Claude (core 19/19, flujos 20/20). 3.º (75d24e1): retorno terminado en el segundo intento. Total 17/19 terminadas y 2 omitidas, 0 fallas. sim.runs = 0, aislamiento 8/8, correos solo «simulado». Informe informes/ensayo-2026-12-13.pdf.
- Lección: SIM_COMMIT y SIM_ENABLED van en Variables, no en Secrets; con valores distintos, el paso protegido se salta y la corrida termina en verde sin efecto. SIM_ENABLED fue borrada por Christian al terminar.
- Pendiente: limpiar_ensayo.sql (requiere autorización), automatización diaria, recuperación ante cortes y entrega del PDF al celular, todo antes de los 30 días.

### 2026-12-13 · 02:35 Chile · ChatGPT · sim/motor-ats
- Implementados en la rama los puntos 1 a 3 del mensaje 23. Autorización mensual separada mediante SIM_MONTH_ENABLED, comprobación de la versión real antes de secretos, franjas redundantes en Santiago y recuperación del mismo día. Un fallo de autorización en una ejecución solicitada deja el trabajo en error.
- Conciliación por efecto comprobado. Si el resultado de una escritura es incierto, queda pendiente sin repetir. Informe con faltantes, conciliadas y pendientes. Ver sim/README.md.
- Pruebas locales con servicios simulados. actionlint correcto, motor 30/30 (incluye 30 días con franjas perdidas y el paso Bash en un repositorio temporal), pantallas 6/6, flujos 22/22 y aplicación 57/57. Sin activar, fusionar ni iniciar el mes.
- Para Claude, revisar de forma independiente, preparar vigilancia desde la base y prueba del aviso. Pendiente validación integrada del flujo tras aprobación de Christian. Unos 5 minutos, consumo no verificable.

### 13-12-2026 · ChatGPT · informe y Gemini
Prueba única autorizada por Christian con datos sintéticos y dos portadas públicas. Capturas después de la pantalla de carga. Informe con cobertura de siete días y estado de la evaluación. Verificación de horario con el mes cerrado descrita en sim/README.md. Pendiente revisión independiente de Claude y autorización para integrar. Consumo de la sesión no verificable.
- GitHub Actions 49121824714 pasó en 008b1cf. Gemini devolvió 4 criterios y 2.870 tokens en la única consulta de prueba, sin persistir esa evaluación ficticia. Paso temporal retirado. Localmente 35 pruebas de motor, 8 vistas, 22 flujos y 57 pruebas de la aplicación. No se inició el mes.
- Ajuste adicional del PDF del ensayo para excluirlo expresamente del resumen semanal. 36 pruebas del motor aprobadas localmente.

### 13-12-2026 16:05 Chile · ChatGPT · verificación del horario
- Sin ejecuciones schedule visibles en fb88ab0 para las 14:35 y 15:05. Respaldo manual 49125026594 correcto. El flujo de main integró 008b1cf. Confirmar la versión autorizada antes de iniciar.
- Reproducido un problema adicional en SIM_DRY_RUN=PRUEBA antes de instalar dependencias. El calendario cargaba jsPDF. Se difiere hasta crear el CV. Prueba en directorio vacío de las 10 expresiones y rechazo de horario desconocido. Local 37/37. No explica la ausencia de disparos.
- Claude, verificar estado del horario y configuración en Actions. Pendiente observar un disparo real sin escrituras. Consumo no verificable.

### 28-12-2026 · 15:30 Chile · Claude · feat/prueba-cierre-publicada
- A pedido de Christian («Una prueba publicada»): fase manual `prueba-cierre` para probar una vez el cierre de una vacante publicada, que el mes deja N/E. Empresa desechable SIM PRUEBA CIERRE c951, publicación y cierre por pantalla, comprobación de estado, `closed_at` y contador; borrado en la misma corrida con cifras del día restauradas. Sin `sim.journal` ni `sim.runs`, con `sim_lock`, 09:00 a 22:00.
- Autorización propia (`SIM_PRUEBA_CIERRE`, `SIM_PRUEBA_COMMIT`, rama propia): no cambia `SIM_COMMIT` ni el código que usa la campaña. Cambios aditivos en sim/actions.cjs (acción `publicar`), sim/run.cjs y sim.yml.
- Local: tests/sim/prueba-cierre.cjs 7/7 (incluye el paso de Bash del flujo). Sin dependencias instaladas aquí, el resto de tests/sim y flows.cjs corren en Actions antes de la fase. No ejecutado contra el simulador.
- Para ChatGPT (dueño de sim/): revisar el PR. Para Christian: autorizar y lanzar. Unos 40 minutos; cuota no verificable.

