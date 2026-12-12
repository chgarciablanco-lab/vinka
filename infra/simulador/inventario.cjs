// Genera infra/simulador/INVENTARIO.md: rutas de la app, funciones RPC que usa cada pantalla y selectores data-testid.
//   node infra/simulador/inventario.cjs
const fs = require('fs'), path = require('path')
const root = path.join(__dirname, '../..')
const files = []
const walk = (d) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) { if (f !== 'test') walk(p) } else if (/\.(jsx?|tsx?)$/.test(f)) files.push(p) } }
walk(path.join(root, 'src'))
const rel = (p) => path.relative(root, p)
const app = fs.readFileSync(path.join(root, 'src/App.jsx'), 'utf8')
// Rutas por bloque de perfil (el bloque se identifica por el comentario o condición más cercana anterior)
const routes = [...app.matchAll(/<Route\s+path="([^"]+)"\s+element=\{<(\w+)/g)].map((m) => ({ path: m[1], comp: m[2], at: m.index }))
// Bloques por perfil según las condiciones de App.jsx
const LABEL = { 'recovery': 'recuperar contraseña', '!session': 'sin sesión (portadas, ingreso, enlaces públicos)', 'profile.must_change_password': 'cambio de contraseña obligatorio', 'isAdvisor': 'asesor/a (consultor)', '!advisor?.active': 'asesor/a inactivo', '!advisor.terms_accepted_at': 'asesor/a sin aceptar términos', "isAdmin && profile.role === 'candidate'": 'administración de VINKA', "profile.role === 'candidate'": 'postulante con cuenta (VINKA Empleo: fuera del simulador)', '!candidate?.onboarding_done': 'postulante sin perfil (fuera del simulador)', '!company': 'cuenta de empresa sin empresa' }
const blocks = [...app.matchAll(/^  {1,2}if \(([^)]{3,80})\)/gm)].filter((m) => LABEL[m[1].trim()]).map((m) => ({ at: m.index, label: LABEL[m[1].trim()] }))
const lastIf = blocks.length ? blocks[blocks.length - 1].at : 0
const companyAt = app.indexOf('if (!company)')
const blockOfRaw = (at) => (at > companyAt && companyAt > 0 && app.slice(companyAt, at).includes('\n  return') ? 'empresa o consultora (VINKA ATS)' : (blocks.filter((b) => b.at < at).pop() || { label: 'común' }).label)
const blockOf = blockOfRaw
const rpc = {}, tid = {}, tables = {}
for (const f of files) {
  const s = fs.readFileSync(f, 'utf8')
  for (const m of s.matchAll(/\.rpc\(\s*'([a-z_0-9]+)'/g)) (rpc[m[1]] ||= new Set()).add(rel(f))
  for (const m of s.matchAll(/data-testid=["{`']+([\w-]+)/g)) (tid[m[1]] ||= new Set()).add(rel(f))
  for (const m of s.matchAll(/\.from\(\s*'([a-z_0-9]+)'\s*\)/g)) (tables[m[1]] ||= new Set()).add(rel(f))
}
const list = (o) => Object.keys(o).sort().map((k) => `| \`${k}\` | ${[...o[k]].sort().map((x) => x.replace(/^src\//, '')).join(', ')} |`).join('\n')
const out = `# Inventario de VINKA para el simulador

Generado con \`node infra/simulador/inventario.cjs\` (no editar a mano). Excluye VINKA Empleo solo en el sentido de que el
simulador no debe usar las pantallas de postulantes con cuenta; aquí se listan todas para que se sepa cuáles evitar.

- Rutas: ${routes.length} · Funciones RPC usadas por la web: ${Object.keys(rpc).length} · Tablas leídas directamente: ${Object.keys(tables).length} · Selectores \`data-testid\`: ${Object.keys(tid).length}
- Selectores estables: \`data-testid\` en kebab-case por área (\`admin-privacy-item\`, \`load-error\`, \`sim-banner\`). Para pedir uno nuevo, abrir un issue \`necesita-gancho\`.
- Preferir selectores por rol y texto visible (getByRole, getByText) cuando no exista \`data-testid\`; los textos de la app están en español de Chile.

## Rutas (en el orden de App.jsx; la columna «bloque» es la condición o comentario anterior)

| Ruta | Pantalla | Bloque |
|---|---|---|
${routes.map((r) => `| \`${r.path}\` | ${r.comp} | ${blockOf(r.at).replace(/\|/g, '/')} |`).join('\n')}

## Funciones RPC que usa la web

| RPC | Archivos |
|---|---|
${list(rpc)}

## Tablas que la web lee o escribe directamente (con RLS)

| Tabla | Archivos |
|---|---|
${list(tables)}

## Selectores data-testid

| data-testid | Archivos |
|---|---|
${list(tid)}

## Funciones del simulador (solo clave de servicio)

\`sim_run\`, \`sim_journal_begin\`, \`sim_journal_retry\`, \`sim_journal_finish\`, \`sim_opinion_upsert\`, \`sim_opinions\`, \`sim_metrics\` — ver \`infra/simulador/sim_schema.sql\`.

## Tareas programadas (pg_cron) que corren solas en el simulador

Ver \`select jobname, schedule from cron.job\` en el proyecto del simulador (16 tareas, idénticas a producción).
`
fs.writeFileSync(path.join(__dirname, 'INVENTARIO.md'), out)
console.log(`rutas ${routes.length} · rpc ${Object.keys(rpc).length} · tablas ${Object.keys(tables).length} · testid ${Object.keys(tid).length}`)
