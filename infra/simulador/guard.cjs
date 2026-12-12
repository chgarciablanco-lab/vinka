// Protección contra producción para TODA herramienta del simulador (Node). Llamar al inicio:
//   const { assertSimulator } = require('../../infra/simulador/guard.cjs'); assertSimulator()
// Aborta el proceso (código 2) si detecta cualquier señal de producción. No hace llamadas de red.
const PROD_REF = 'jifhlhbntcfnvmcpbexo'
const PROD_HOSTS = /(vinka-alpha|vinka-ats|vinka-empleo)\.vercel\.app/i

function problems(env = process.env) {
  const out = []
  const url = env.SIM_SUPABASE_URL || ''
  const ref = (url.match(/^https:\/\/([a-z]{20})\.supabase\.co\/?$/) || [])[1]
  if (!url) out.push('falta SIM_SUPABASE_URL')
  else if (!ref) out.push('SIM_SUPABASE_URL no tiene la forma https://<ref>.supabase.co')
  if (ref === PROD_REF) out.push('SIM_SUPABASE_URL es el proyecto de PRODUCCIÓN')
  if (env.SIM_EXPECTED_REF && ref && ref !== env.SIM_EXPECTED_REF) out.push(`SIM_SUPABASE_URL (${ref}) no es el proyecto esperado (${env.SIM_EXPECTED_REF})`)
  // Ninguna variable de entorno puede mencionar producción (incluye claves copiadas por error)
  for (const [k, v] of Object.entries(env)) {
    if (typeof v !== 'string') continue
    if (v.includes(PROD_REF)) out.push(`la variable ${k} menciona el proyecto de producción`)
    if (k.startsWith('SIM_') && PROD_HOSTS.test(v)) out.push(`la variable ${k} apunta a la web de producción`)
    // Una clave JWT de Supabase dice a qué proyecto pertenece
    if (/^eyJ[\w-]+\.eyJ[\w-]+\./.test(v)) {
      try { const p = JSON.parse(Buffer.from(v.split('.')[1], 'base64url').toString()); if (p.ref === PROD_REF) out.push(`la variable ${k} es una clave de PRODUCCIÓN`); if (ref && p.ref && p.ref !== ref) out.push(`la variable ${k} es de otro proyecto (${p.ref})`) } catch { /* no es JWT */ }
    }
  }
  if (env.SIM_WEB_URL && PROD_HOSTS.test(env.SIM_WEB_URL)) out.push('SIM_WEB_URL es la web de producción')
  return out
}

function assertSimulator(env = process.env) {
  const p = problems(env)
  if (p.length) {
    console.error('✘ PROTECCIÓN DEL SIMULADOR: se detiene sin hacer nada.\n  - ' + p.join('\n  - '))
    process.exit(2)
  }
  return true
}

// Para usar en las peticiones salientes (Playwright route o fetch): bloquea cualquier URL de producción
function isProductionUrl(u) { return String(u).includes(PROD_REF) || PROD_HOSTS.test(String(u)) }

module.exports = { assertSimulator, problems, isProductionUrl, PROD_REF }
