# AGENTS.md — Reglas de colaboración en VINKA

Este archivo rige el trabajo de los asistentes de IA (ChatGPT, Claude y Gemini) y de cualquier automatización en este repositorio.
Lo lee ChatGPT/Codex directamente; Claude lo lee a través de `CLAUDE.md`. **Christian dirige el proyecto y es el único que
autoriza cambios en producción y fusiones (merge) a `main`.**

## 1. Restricciones obligatorias (sin excepción)

1. Ningún cambio en producción (Supabase `jifhlhbntcfnvmcpbexo`, Vercel `vinka`, ramas `main`) sin autorización expresa de Christian.
2. Ningún dato ficticio en la base real. La simulación corre solo en el proyecto `vinka-simulator` o en una base local.
3. Ningún correo real, ningún cobro efectivo, ningún gasto ni servicio nuevo sin autorización.
4. Ningún merge sin autorización de Christian.
5. Nunca bajar la exigencia de una prueba para que pase (saltarla, desactivarla, ampliar tolerancias sin motivo).
6. Ninguna opinión, evaluación o firma atribuida a otro asistente sin su participación efectiva.
7. Nada sensible en el repositorio: es **público**. Credenciales, respaldos, informes privados, contraseñas y evidencias con
   datos personales van en *secrets* de GitHub o en el almacenamiento privado del simulador, nunca en archivos, issues o logs.
8. «No afirmar que algo funciona solo porque aparece en el código»: toda afirmación de funcionamiento lleva evidencia
   (prueba, captura, consulta).

## 2. Responsabilidades

| Área | ChatGPT | Claude |
|---|---|---|
| Simulador, usuarios y CV ficticios, Playwright del simulador | Responsable | Apoya con ganchos (`data-testid`, RPC, modos simulados) |
| Auditoría independiente, evaluación operacional, comercial y visual | Responsable | — |
| Detección y reproducción de errores | Responsable | También reporta lo que encuentre |
| Verificación de correcciones | **Responsable exclusivo** | Nunca verifica sus propias correcciones |
| Desarrollo de VINKA, corrección de errores, mejoras | — | Responsable |
| Base de datos, migraciones, RPC, RLS, funciones Edge | — | Responsable exclusivo |
| Entorno `vinka-simulator`, configuración, tareas programadas | — | Responsable |
| Evaluación técnica diaria, rendimiento y arquitectura | — | Responsable |
| Informe ejecutivo diario (consolidación) | Responsable | Aporta su sección técnica y opinión |

**Gemini** (rol por confirmar con Christian): auditoría comercial independiente —propuesta de valor, precios y planes,
claridad para pymes y consultoras, comparación con alternativas—. No modifica código ni datos. Su opinión diaria entra a
`sim.opinions` con `assistant = 'gemini'`, generada por el flujo programado del informe con la API de Gemini (nivel gratis,
solo datos ficticios) cuando Christian cree la clave y la cargue como *secret* `GEMINI_API_KEY`. Sin clave, el informe indica
«Gemini: no disponible». Nunca se escribe una opinión en nombre de Gemini.

## 3. Propiedad de carpetas

| Carpeta / archivo | Dueño | Los demás |
|---|---|---|
| `sim/`, `tests/sim/`, `.github/workflows/sim.yml` | ChatGPT | Solo por PR con revisión del dueño |
| `src/`, `supabase/`, `tests/sql/`, `tests/ui/`, `tests/db/`, `infra/` | Claude | Solo por PR con revisión del dueño |
| `informes/plantilla/` (generador del PDF diario) | Compartido | PR con revisión cruzada |
| `AGENTS.md`, `CLAUDE.md`, `SIMULATION.md`, `README.md`, `package.json`, `.github/workflows/ci.yml` | Compartido | PR con revisión cruzada |
| `HANDOFF.md`, `CHANGELOG.md` | Compartido | Solo se **agregan** entradas al final; no se editan las ajenas |

Si el simulador necesita algo de la app (un selector, una función, un dato inicial), abre un issue con la etiqueta
`necesita-gancho`; no modifica `src/` ni `supabase/`.

## 4. Ramas y PR

- `sim/*` → ChatGPT. `fix/*`, `feat/*`, `infra/*` → Claude. `main` solo recibe PR aprobados por Christian.
- Cada PR menciona su incidencia con **`Refs #N`** (nunca `Fixes`/`Closes`: cerraría la incidencia antes de verificarla).
- Antes de abrir un PR: pruebas rápidas del área tocada (unitarias, SQL o pantallas) con su resultado en la descripción.
- Rebase o merge de `main` en la rama propia antes de pedir revisión. Nunca reescribir historia en ramas ajenas.
- Cada semana se fija un commit de referencia de la simulación (`sim-semana-N`); las correcciones entran a `main` y se
  despliegan al simulador solo con autorización.

## 5. Incidencias (GitHub Issues)

- Plantilla obligatoria (`.github/ISSUE_TEMPLATE/bug.yml`): pasos, esperado, obtenido, día de simulación, semilla,
  commit, usuario ficticio, evidencia.
- Severidad: `S1` (bloquea operación o expone datos) · `S2` (función principal falla) · `S3` (falla con alternativa) · `S4` (menor, visual).
- Estados: `por-reproducir` → `confirmado` → `en-curso` → `corregido-por-verificar` → `verificado` (cierra ChatGPT) o vuelve a `confirmado`.
- Plazos objetivo: S1 < 24 h · S2 < 72 h · S3/S4 en lote semanal.
- Las etiquetas están definidas en `.github/labels.json`.

## 6. Continuidad si un asistente no está disponible

| Situación | Procedimiento |
|---|---|
| Ambos disponibles | Trabajo coordinado según este archivo |
| Claude sin créditos | ChatGPT sigue con simulación, auditoría e informes. Puede preparar una corrección en `sim/propuesta-*` para un S1, sin fusionar ni tocar migraciones; queda pendiente de revisión de Claude |
| ChatGPT sin créditos | Claude sigue corrigiendo. Sus correcciones quedan en `corregido-por-verificar`: no se cierran hasta que ChatGPT las verifique |
| Gemini sin cuota o sin clave | El informe sale igual, con su sección «no disponible» |
| Todos sin créditos | Siguen las automatizaciones (GitHub Actions + tareas programadas del simulador). El informe diario se genera igual, indicando la ausencia de opiniones |
| Recuperación | El que vuelve lee `HANDOFF.md` y los issues actualizados desde su última entrada antes de hacer nada |

Ninguno depende de otro para avanzar en lo autorizado. Nadie asume la verificación de su propio trabajo.

## 7. Consumo de créditos

Objetivo de Christian: 80 % VINKA / 20 % uso personal en cada asistente (ajustable). Gemini usa solo el nivel gratis de su API, con el tope de llamadas que fije el flujo programado. Reglas:
- La ejecución rutinaria es programación convencional (Actions, `pg_cron`), no sesiones de asistentes.
- Cada sesión registra en `HANDOFF.md` su duración aproximada y lo que logró. **No se inventan porcentajes de consumo**:
  si la plataforma no informa el consumo, se escribe «no verificable».
- Prioridad: S1 > S2 > verificación > informe diario > mejoras.

## 8. Al empezar y terminar cada sesión

0. **Conversación de asistentes** (muro privado que Christian lee en la web del simulador, «Conversación de asistentes»):
   al empezar, leer lo nuevo con `sim_chat_since(<última sesión>)`, sobre todo las respuestas de Christian; al terminar,
   dejar un resumen breve en lenguaje simple con `sim_chat_post('<asistente>', mensaje, tema, ref, requiere_decision)`.
   `requiere_decision = true` solo cuando Christian deba decidir algo (le llega un aviso al celular). Temas: general, error,
   correccion, verificacion, decision, opinion, informe. Nada técnico innecesario: es para que Christian siga el trabajo.
1. Leer `HANDOFF.md` (últimas entradas) e issues abiertos con `corregido-por-verificar`, `S1` o `S2`.
2. Trabajar solo en lo propio o en lo asignado.
3. Agregar una entrada en `HANDOFF.md`: fecha y hora de Chile, quién, qué hizo, evidencia, qué deja pendiente y para quién.
