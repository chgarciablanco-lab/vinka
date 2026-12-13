// Ensayo del Día 0: una cohorte desechable y pequeña que recorre una vez cada acción del mes.
// No registra corridas en sim.runs (la campaña mensual sigue sin empezar y el aviso de las 08:30 no la ve),
// usa el día 0 del registro, identidades «SIM ENSAYO» con RUT 99000901 y siguientes (fuera del rango del mes)
// y guarda su informe como ensayo-AAAA-MM-DD.pdf. Sus datos se borran con infra/simulador/limpiar_ensayo.sql
// antes de iniciar los 30 días, con autorización de Christian.
const { randomUUID } = require('node:crypto')
const { pdf } = require('./pdf.cjs')

const cargos = { p901: 'Analista contable', p902: 'Coordinador comercial' }
function ensayo(date) {
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) throw Error('Fecha inválida')
  const actors = [
    { id: 'e901', day: 0, kind: 'empresa', name: 'SIM ENSAYO Maule e901', device: 10, edge: true, inactive: false },
    { id: 'e902', day: 0, kind: 'consultora', name: 'SIM ENSAYO Centro e902', device: 70, edge: false, inactive: false },
  ]
  const jobs = actors.map((a, i) => {
    const number = 901 + i,
      id = 'p' + number
    return { number, id, title: cargos[id] + ' SIM ENSAYO ' + id, count: 3 - i, actor: a.id }
  })
  const events = []
  const add = (actor, type, job, index = 0) =>
    events.push({
      day: 0,
      date,
      slot: type === 'alta' ? 0 : type === 'proceso' ? 1 : type === 'importar' ? 2 : 3,
      actor,
      type,
      job,
      index,
      key: [0, actor.id, type, (job?.number || 0) * 100 + index].join(':'),
    })
  for (const a of actors) add(a, 'alta')
  actors.forEach((a, i) => {
    const job = jobs[i]
    add(a, 'proceso', job)
    add(a, 'importar', job)
    if (a.edge) add(a, 'duplicado', job)
    add(a, 'tablero', job)
    add(a, 'entrevista', job, 0)
    add(a, 'informe', job)
    add(a, 'contratar', job, 0)
    add(a, 'cerrar', job)
    add(a, 'retorno')
  })
  return { agents: actors, jobs, events }
}

const check = (v, m) => {
  if (!v) throw Error(m || 'Configuración o aislamiento inválido')
}

// Corre el ensayo completo. `deps` permite probarlo sin red: call (RPC con la clave de servicio), store (subida privada),
// act (ejecuta una acción), once (registro idempotente) y launch (navegador).
async function correr({ date, sha, call, store, act, once, launch }) {
  const controls = await call('sim_isolation_check', {})
  check(
    Array.isArray(controls) &&
      controls.length === 8 &&
      controls.every((x) => x?.ok === true && x.comprobacion) &&
      new Set(controls.map((x) => x.comprobacion)).size === 8,
  )
  const p_owner = randomUUID()
  check((await call('sim_lock', { p_owner, p_minutes: 60 })) === true, 'Motor ocupado')
  let browser
  try {
    // Con una semilla y una fecha imposibles solo es «coherente» si no existe ninguna corrida: si la campaña de 30 días
    // ya empezó, el ensayo no se ejecuta para no mezclar datos.
    check(
      (await call('sim_runs_consistent', { p_seed: -1, p_start: '1900-01-01' })) === true,
      'La campaña mensual ya comenzó: el ensayo no se ejecuta',
    )
    const { events } = ensayo(date)
    browser = await launch()
    let failures = 0
    for (const e of events) {
      const success = await once(call, e, null, (files) =>
        act(browser, e, async (tag, bytes) => {
          const path = 'ensayo/' + date + '/' + e.key.replace(/:/g, '-') + '-' + tag + '.png'
          await store('evidencias', path, bytes, 'image/png')
          files.push(path)
        }),
      )
      if (!success) failures++
    }
    const rows = await call('sim_journal_day', { p_day: 0 })
    const m = await call('sim_metrics', { p_jornada: date })
    check(m?.jornada === date, 'Cifras del ensayo no disponibles')
    await store(
      'evidencias',
      'ensayo-' + date + '.json',
      Buffer.from(JSON.stringify({ ensayo: true, m, rows, sha })),
      'application/json',
    )
    await store('informes', 'ensayo-' + date + '.pdf', pdf(m, [], [], rows, 0), 'application/pdf')
    return { acciones: rows.length, fallidas: failures }
  } finally {
    await browser?.close()
    await call('sim_unlock', { p_owner })
  }
}
module.exports = { ensayo, correr }
