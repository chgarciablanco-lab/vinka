# Vinka Simulator · ATS interno

Rama de trabajo sim/motor-ats sobre infra/simulacion 68dfe53. No hay programación activa.
Solo se han ejercitado servicios simulados en local. La aceptación en el proyecto aislado es posterior.

## Reproducción local sin cuentas

Desde la raíz, Node 24 y Chromium. Tras instalar dependencias, las pruebas de navegador interceptan las peticiones y leen dist. No necesitan secretos ni hacen llamadas a Supabase.

```sh
npm ci --ignore-scripts
npm ci --prefix sim --ignore-scripts
node --test tests/sim/core.cjs
VITE_SUPABASE_URL=https://invhedpvxkjdykyobgon.supabase.co VITE_SUPABASE_ANON_KEY=sim-local-only npm run build
export SIM_CHROME=/usr/bin/google-chrome
node tests/sim/browser.cjs
node tests/sim/flows.cjs
```

## Alcance y separación de responsabilidades

- plan.cjs genera un calendario reproducible en hora de Santiago. Cuotas de entrada sintéticas por semana, distribución variable y operaciones posteriores que pueden quedar fuera de los 30 días. No usar los resultados como previsión comercial. No se publica en Empleo.
- Las altas son fixtures confirmadas por servicio, sin correo. El alta asistida no mide la conversión real. Un consultor tiene un espacio de consultora. Las identidades y los identificadores de prueba se mantienen internos. No enviarlos a Gemini.
- Navegador con credenciales de prueba para guardar borradores, importar fichas CSV, repetir importaciones, consultar el tablero y retornar. El resto usa operaciones autenticadas del perfil. Un proceso sigue siendo un borrador interno. El generador de PDF de candidato se usa solo en la evaluación de una ficha por proceso elegible. El porcentaje por canal depende del plan y no se fuerza.
- Los datos para el informe se calculan con sim_close_day y sim_daily_stats. Las opiniones provienen exclusivamente de sim_opinions. El PDF y el JSON de operaciones se guardan en la raíz de los contenedores privados informes y evidencias. Las capturas van bajo la fecha. Sin publicación de artefactos, correo, notificación o transferencia externa. El JSON privado requiere depuración adicional antes de una eventual integración de Gemini.
- Cada acción se registra antes de escribir. Repetir una franja no reejecuta claves existentes. Un corte durante una acción exige conciliar el efecto en Vinka antes de permitir un reintento. No hay recuperación automática de escrituras parciales. Revisar el registro privado y los archivos antes de reanudar. No cambiar semilla ni fecha. Nunca reutilizar el simulador con otra cohorte sin un reinicio aislado y autorizado.

## Revisión del Día 0, pendiente de autorización

1. Revisar el diff con Claude. Confirmar que la web muestra la franja, las funciones simuladas y los informes privados. Revalidar las ocho comprobaciones antes de escribir. No usar credenciales reales de clientes ni de producción.
2. El workflow solo admite disparo manual. GitHub necesita que la definición exista en la rama predeterminada para ofrecer dispatch. Sin fusionar se pueden correr las pruebas locales anteriores. No fusionar ni activar por importar el paquete.
3. El adaptador de integración requiere conexión TLS al host directo del proyecto aislado (verificar IPv6 y certificado en el ejecutor). Antes de habilitarlo revisar con Claude la sustitución de SIM_DB_PASSWORD por una conexión de lectura de privilegios mínimos. No guardar claves en el código. Requiere SIM_SERVICE_ROLE_KEY, SIM_ANON_KEY y SIM_PASSWORD_SEED aleatoria estable de al menos 32 caracteres en secretos. SIM_START es fecha ISO, SIM_SEED un entero, SIM_COMMIT el SHA exacto aprobado, SIM_EXPECTED_REF, SIM_WEB_URL y SIM_SUPABASE_URL están fijados en el flujo. Dejar SIM_ENABLED sin definir. No se requiere clave Gemini.
4. Validar con una cohorte desechable separada la creación de cada perfil, las políticas de acceso, la lectura de una ficha, la entrevista, la evaluación con IA simulada, contratación y cierre. Confirmar que no se emite correo, que el informe se descarga desde administración y que la reanudación no duplica datos. No usar una corrida mensual para estas pruebas.
5. Después de la autorización mensual se podrá configurar un disparador separado para auto. Ventanas desde 08:30, 11:00, 14:30 y 17:00 por 90 minutos. Cierre del día anterior de 07:45 a 08:29. Las franjas manuales 0 a 3 corresponden a altas, procesos, importación y seguimiento. El modo automático no recupera ventanas perdidas. Antes de iniciar, acordar alertas, copias y restauración privada, entrega a las 08:30 y retención.
6. Pendientes de ampliación: registro desde interfaz, invitaciones multicliente, escenarios de red y formatos defectuosos, ofertas, suscripciones demo, distribución de operaciones por canal, informes semanales, costos reales, envío de alertas y evaluaciones externas. El código no configura las cuentas de los asistentes.
