// Evalúa la salida de un guion de pantallas. Falla con:
//  - cualquier comprobación en falso, aunque esté al comienzo o al medio de una línea
//    («Hoja de pago: false · resumen: true» antes se aprobaba porque solo se miraba el final de la línea);
//  - una comprobación estructurada (RESULTADOS {...}) con ok: false, o marcada con ✘;
//  - errores JS, violaciones de accesibilidad, desbordes, rutas no abiertas o un guion que falló;
//  - un guion sin ninguna comprobación (lo que no verifica nada no se da por aprobado).
const SEGMENT_FALSE = /(?:^|[\s·|,;(])[^:\n·|]{0,200}:\s*(?:false|NULO|undefined|NaN)(?=\s*(?:$|[·|,;)]))/
const BAD_LINE = /FALLÓ|^\s*✘|errores( JS)?: (?!none\b|0\b)|con desborde horizontal: [1-9]|con errores JS: [1-9]|violaciones axe: [1-9]|rutas redirigidas \(no probadas\): [1-9]/

// Resultados estructurados: una línea «RESULTADOS {"checks":[{"name":"…","ok":true}, …]}» por guion
function structured(out) {
  const res = []
  for (const l of String(out || '').split('\n')) {
    const m = l.match(/^RESULTADOS (.*)$/)
    if (!m) continue
    try { const j = JSON.parse(m[1]); for (const c of j.checks || []) res.push(c) } catch { res.push({ name: 'RESULTADOS ilegible', ok: false }) }
  }
  return res
}

function failures(out) {
  const checks = structured(out)
  // Con resultados estructurados, las líneas ✔/✘ son su copia legible: se cuentan una sola vez (desde RESULTADOS)
  const lines = String(out || '').split('\n').filter((l) => !l.startsWith('RESULTADOS ') && !(checks.length && /^\s*[✔✘] /.test(l)))
  const bad = lines.filter((l) => SEGMENT_FALSE.test(l) || BAD_LINE.test(l))
  for (const c of checks) if (c.ok !== true) bad.push(`✘ ${c.name}${c.detail ? ` (${c.detail})` : ''}`)
  const anyTrue = checks.some((c) => c.ok === true) || lines.some((l) => /:\s*true\s*(?:$|[·|,;)])|pantallas revisadas: [1-9]|^\s*✔/.test(l))
  if (!anyTrue) bad.push('sin comprobaciones: el guion no verificó nada')
  return [...new Set(bad)]
}

module.exports = { failures, structured }
