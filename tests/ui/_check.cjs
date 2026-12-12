// Aserciones individuales para los guiones de pantalla. Cada comprobación es un resultado propio (nunca se juntan
// varias en una línea de texto que pudiera ocultar un «false»). Al final, print() deja una línea por comprobación
// (✔/✘) y una línea «RESULTADOS {...}» que lee tests/ui/_eval.cjs.
function checker() {
  const checks = []
  const ok = (name, cond, detail) => { checks.push({ name, ok: cond === true, ...(cond === true ? {} : { detail: detail || `valor: ${JSON.stringify(cond)}` }) }); return cond === true }
  const print = (extra = []) => {
    const lines = checks.map((c) => `${c.ok ? '✔' : '✘'} ${c.name}${c.ok ? '' : ` — ${c.detail}`}`)
    console.log([...lines, ...extra].join('\n'))
    console.log('RESULTADOS ' + JSON.stringify({ checks }))
  }
  return { ok, checks, print }
}
module.exports = { checker }
