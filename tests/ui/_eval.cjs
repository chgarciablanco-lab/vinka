// Evalúa la salida de un guion de pantallas. Falla: cualquier comprobación en falso, error JS, violación de accesibilidad,
// desborde, ruta no abierta (redirigida) o un guion sin ninguna comprobación (lo que no verifica nada no se da por aprobado).
function failures(out) {
  const lines = String(out || '').split('\n')
  const bad = lines.filter((l) => /:\s*(false|NULO)\s*$|FALLÓ|errores( JS)?: (?!none\b|0\b)|con desborde horizontal: [1-9]|con errores JS: [1-9]|violaciones axe: [1-9]|rutas redirigidas \(no probadas\): [1-9]/.test(l))
  if (!lines.some((l) => /:\s*true\s*$|pantallas revisadas: [1-9]/.test(l))) bad.push('sin comprobaciones: el guion no verificó nada')
  return bad
}
module.exports = { failures }
