# Vinka Simulator · ATS interno

Rama sim/motor-ats. Día 0 completado. La automatización mensual requiere revisión, integración y autorización por separado.

## Reproducción local sin cuentas

Desde la raíz, Node 24 y Chromium. Tras instalar dependencias, las pruebas de navegador interceptan las peticiones y leen dist. No necesitan secretos ni hacen llamadas a Supabase.

```sh
npm ci --ignore-scripts
npm ci --prefix sim --ignore-scripts
node --test tests/sim/core.cjs tests/sim/automation.cjs
VITE_SUPABASE_URL=https://invhedpvxkjdykyobgon.supabase.co VITE_SUPABASE_ANON_KEY=sim-local-only npm run build
export SIM_CHROME=/usr/bin/google-chrome
node tests/sim/browser.cjs
node tests/sim/flows.cjs
```

## Alcance y separación de responsabilidades

- plan.cjs genera un calendario reproducible en hora de Santiago. Cuotas de entrada sintéticas por semana, distribución variable y operaciones posteriores que pueden quedar fuera de los 30 días. No usar los resultados como previsión comercial. No se publica en Empleo.
- Las altas son fixtures confirmadas por servicio, sin correo. El alta asistida no mide la conversión real. Un consultor tiene un espacio de consultora. Las identidades y los identificadores de prueba se mantienen internos. No enviarlos a Gemini.
- Navegador con credenciales de prueba para guardar borradores, importar fichas CSV, repetir importaciones, consultar el tablero, contratar, revisar el cierre y retornar. El resto usa operaciones autenticadas del perfil. Un proceso sigue siendo un borrador interno. La interfaz solo cierra vacantes publicadas. En borradores se registra el intento como omitido y N/E en el PDF. El cierre efectivo se prueba únicamente con una vacante publicada en el doble local. El generador de PDF de candidato se usa solo en la evaluación de una ficha por proceso elegible. El porcentaje por canal depende del plan y no se fuerza.
- La base congela las cifras a las 23:30. El motor solo lee el cierre con sim_daily_stats y se detiene si falta. Las opiniones provienen exclusivamente de sim_opinions. El PDF y el JSON de operaciones se guardan en la raíz de los contenedores privados informes y evidencias. Las capturas van bajo la fecha. El JSON privado permanece en el simulador. Para la evaluación opcional de Gemini se construye un resumen independiente con campos permitidos.
- Cada acción se registra antes de escribir. Repetir una franja no reejecuta claves existentes. Un corte durante una acción exige conciliar el efecto en Vinka antes de permitir un reintento. No hay recuperación automática de escrituras parciales. Revisar el registro privado y los archivos antes de reanudar. No cambiar semilla ni fecha. Nunca reutilizar el simulador con otra cohorte sin un reinicio aislado y autorizado.

## Prueba única del cierre de una vacante publicada

Pedida por Christian el 28-12-2026 para cubrir lo que el mes deja N/E. `node sim/run.cjs prueba-cierre` (fase
`prueba-cierre` de sim.yml, solo a mano) crea la empresa desechable «SIM PRUEBA CIERRE c951», publica una vacante por
pantalla, la cierra por pantalla y comprueba `status = 'closed'`, `closed_at` y que `procesos_cerrados` sube en 1. Después
borra la vacante, la empresa y el usuario en la misma corrida y exige que las cifras del día (`sim_metrics`) vuelvan
exactamente a su valor anterior. No escribe en `sim.journal` ni en `sim.runs`, espera el bloqueo del motor (`sim_lock`) y
solo corre entre 09:00 y 22:00 de Chile con la jornada abierta. La vacante publicada existe unos segundos, solo en el
simulador. Evidencia privada en `evidencias/prueba-cierre/AAAA-MM-DD.json` y sus capturas.

Autorización propia, sin tocar `SIM_COMMIT` ni la campaña: variables `SIM_PRUEBA_CIERRE=AUTORIZADO` y
`SIM_PRUEBA_COMMIT=<SHA completo>` y lanzamiento desde la rama `feat/prueba-cierre-publicada` con ese mismo SHA. Al
terminar, borrar `SIM_PRUEBA_CIERRE`.

## Condiciones del ensayo y de la campaña

1. Revisar el diff con Claude. Confirmar que la web muestra la franja, las funciones simuladas y los informes privados. Revalidar las ocho comprobaciones antes de escribir. No usar credenciales reales de clientes ni de producción.
2. El ensayo solo admite disparo manual. La programación mensual necesita el flujo revisado en la rama principal y su propia autorización.
3. El motor usa la API del simulador, sin conexión directa a PostgreSQL. Requiere ocho controles de aislamiento correctos y las funciones de bloqueo, coherencia, estado de jornada y diario de infra/simulacion. La reserva dura 60 minutos y el flujo se limita a 40. No guardar claves en el código. Requiere SIM_SERVICE_ROLE_KEY, SIM_ANON_KEY y SIM_PASSWORD_SEED aleatoria estable de al menos 32 caracteres en secretos. SIM_START es fecha ISO, SIM_SEED un entero, SIM_COMMIT el SHA exacto aprobado, SIM_EXPECTED_REF, SIM_WEB_URL y SIM_SUPABASE_URL están fijados en el flujo. Dejar SIM_ENABLED sin definir. No se requiere clave Gemini.
4. Validar con una cohorte desechable separada la creación de cada perfil, las políticas de acceso, la lectura de una ficha, la entrevista, la evaluación con IA simulada, contratación y cierre. Confirmar que no se emite correo, que el informe se descarga desde administración y que la reanudación no duplica datos. No usar una corrida mensual para estas pruebas.
5. Validar la programación, copias, alertas y entrega del informe antes del mes. Ver las instrucciones siguientes.
6. Pendientes de ampliación: registro desde interfaz, invitaciones multicliente, escenarios de red y formatos defectuosos, ofertas, suscripciones demo, distribución de operaciones por canal, informes semanales, costos reales, envío de alertas y evaluaciones externas. El código no configura las cuentas de los asistentes.

## Ensayo del Día 0 (fase `ensayo`)

- `node sim/run.cjs ensayo` (o fase `ensayo` en el flujo manual) crea una cohorte desechable: 1 empresa y 1 consultora «SIM ENSAYO», RUT 99000901 y siguientes, 2 procesos y 5 fichas, y recorre una vez alta, proceso, importación, duplicado, tablero, entrevista, informe con IA simulada, contratación, cierre y retorno.
- Usa el día 0 del registro y no crea corridas en `sim.runs`: la campaña mensual sigue sin empezar, el aviso de las 08:30 no lo considera y `sim_runs_consistent` no queda atado a esa fecha. Se niega a correr si ya existe alguna corrida mensual.
- Requiere las 8 comprobaciones de aislamiento y la reserva del motor. No necesita `SIM_START` ni `SIM_SEED`; sí `SIM_ENABLED=AUTORIZADO` y `SIM_COMMIT` igual al SHA ejecutado.
- Resultado privado: `informes/ensayo-AAAA-MM-DD.pdf`, `evidencias/ensayo-AAAA-MM-DD.json` y capturas en `evidencias/ensayo/AAAA-MM-DD/`. El registro público de Actions solo muestra conteos.
- Antes de los 30 días se borran sus datos con `infra/simulador/limpiar_ensayo.sql` (transacción, solo simulador, se niega si ya hay corridas), con autorización de Christian.
- Si falla un retorno del Día 0, volver a lanzar la fase ensayo bajo la reserva permite un solo segundo intento de esa lectura. Se conservan los detalles del primer intento. Las acciones terminadas u omitidas no se repiten. Una acción iniciada, una escritura fallida o un segundo fallo requieren revisión manual. La campaña mensual no usa esta excepción.

## Automatización mensual

- Sin SIM_MONTH_ENABLED el trabajo programado queda desactivado. El ensayo manual usa únicamente SIM_ENABLED. La fase verificar no accede a los secretos.
- Tras revisión y autorización de Christian, fijar SIM_START (AAAA-MM-DD de Santiago), SIM_SEED y SIM_COMMIT (40 caracteres del motor revisado). Activar con SIM_MONTH_ENABLED=AUTORIZADO. Para pausar, retirar esa variable y comprobar si ya hay un trabajo en curso. Retirarla al terminar el último informe.
- Los disparos programados parten de main, comprueban la pertenencia del SHA al historial de sim/motor-ats y ejecutan el código de ese SHA. Los manuales operativos deben partir de sim/motor-ats con la versión exacta. Una autorización incorrecta o una versión distinta fallan antes de utilizar los secretos.
- Hora de Santiago. Altas a las 08:35 y 09:05, procesos a las 11:05 y 11:35, importación a las 14:35 y 15:05, seguimiento a las 17:05 y 17:35 con rescate a las 19:05. Cada intento repasa las franjas anteriores de su jornada en orden. No se trasladan acciones a otro día ni se escribe después del cierre.
- Informe anterior a las 07:30, 07:45 y 08:03, con rescate tardío a las 09:15. Sin sobrescritura. Un informe con operaciones pendientes se guarda y deja la ejecución en error. La programación no garantiza puntualidad. Si GitHub no arranca, se necesita la vigilancia independiente de la base.
- Tras un corte, se verifica el efecto por empresa, proceso y ficha. Solo se completan acciones con efecto comprobado. Retorno y tablero admiten una repetición de lectura. Una escritura incompleta, un duplicado o resultados contradictorios quedan pendientes de revisión. Revisar el JSON privado y el diario antes de intervenir. Nunca borrar el diario para forzar una repetición.
- El PDF distingue lo conciliado, lo pendiente y las operaciones sin registro. El cálculo de tiempos excluye operaciones conciliadas. La alerta de GitHub se limita al registro del flujo. Los avisos del motor al chat requieren la integración de la base.

### Verificación y opinión externa
En la rama del motor, un push ejecuta pruebas sin credenciales del simulador. Tras integrar el flujo en main, SIM_DRY_RUN=PRUEBA con SIM_MONTH_ENABLED ausente permite validar la coincidencia del horario real con la tabla de franjas sin abrir el mes. Retirar SIM_DRY_RUN después de observar la primera prueba. Ambas variables juntas provocan error en el disparo programado.

Solo para cierres autorizados, y tras confirmar proyecto sin facturación, SIM_GEMINI_FREE=CONFIRMADO habilita el uso de GEMINI_API_KEY desde Secrets. Una reserva privada por fecha limita el envío a uno, incluso si falla. Solo se comparten contadores seleccionados y dos portadas locales sin sesión, nunca CV, errores en bruto u otras opiniones. Sin clave, cuota o respuesta válida se genera el PDF con el estado disponible. Los tokens declarados por la API no indican el saldo de las suscripciones.
