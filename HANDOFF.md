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
