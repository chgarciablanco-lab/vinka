// Prueba única del cierre de una vacante publicada, pedida por Christian el 28-12-2026.
// La corrida de 30 días deja todo en borrador (VINKA Empleo queda fuera), así que la interfaz nunca ofrece «Cerrar vacante»
// y los cierres del mes quedan N/E. Esta prueba lo cubre una sola vez, en una empresa desechable «SIM PRUEBA CIERRE»:
//   1. alta de la empresa (verificada, como en el mes),
//   2. vacante creada y publicada por pantalla,
//   3. vacante cerrada por pantalla, comprobando status = 'closed', closed_at y que procesos_cerrados sube en 1,
//   4. borrado de la empresa, la vacante y el usuario en la misma corrida, comprobando que las cifras del día vuelven
//      exactamente a su valor anterior.
// No escribe en sim.journal ni en sim.runs, no corre con el motor ocupado (sim_lock), solo corre entre 09:00 y 22:00 de
// Chile con la jornada abierta, y la vacante publicada vive solo unos segundos en el entorno del simulador.
// Requiere SIM_PRUEBA_CIERRE=AUTORIZADO y SIM_PRUEBA_COMMIT con el SHA exacto, y solo corre desde su propia rama.
const { local } = require('./schedule.cjs')

const RAMA = 'refs/heads/feat/prueba-cierre-publicada'
const actor = {
  id: 'c951',
  day: 0,
  kind: 'empresa',
  name: 'SIM PRUEBA CIERRE c951',
  device: 10,
  edge: false,
  inactive: false,
}
const job = {
  number: 951,
  id: 'p951',
  title: 'Analista de pruebas SIM PRUEBA CIERRE p951',
  count: 0,
  actor: actor.id,
}
const email = 'sim-' + actor.id + '@example.com'
// Cifras que la prueba no puede dejar cambiadas
const CIFRAS = [
  'empresas',
  'consultoras',
  'consultores',
  'procesos',
  'procesos_cerrados',
  'cv',
  'entrevistas',
  'informes',
  'contrataciones',
  'suscripciones_demo',
]

const check = (v, m) => {
  if (!v) throw Error(m || 'Configuración o aislamiento inválido')
}

function authorize(env, head) {
  if (
    !/^[a-f0-9]{40}$/.test(head) ||
    head !== env.SIM_PRUEBA_COMMIT ||
    env.SIM_PRUEBA_CIERRE !== 'AUTORIZADO' ||
    env.GITHUB_EVENT_NAME !== 'workflow_dispatch' ||
    env.SIM_PROGRAMADO === '1' ||
    env.GITHUB_REF !== RAMA ||
    env.GITHUB_SHA !== head
  )
    throw Error('Prueba de cierre no autorizada')
  return head
}

// Motivo corto y sin datos de la página: el registro de Actions es público
const PROPIOS = ['publicación', 'cierre', 'contador de cierres', 'pantalla', 'cierre inesperado', 'estado inesperado']
const motivo = (err) =>
  err?.name === 'TimeoutError'
    ? 'tiempo agotado'
    : /^Vinka [A-Za-z0-9 ]{1,20}$/.test(err?.message || '') || PROPIOS.includes(err?.message)
      ? err.message
      : 'revisar evidencia'

const iguales = (a, b) => CIFRAS.every((k) => a?.[k] === b?.[k])

// deps: call (RPC con la clave de servicio), db (consultas de servicio: findJob, cleanup, leftovers), store (subida
// privada), launch (navegador), perform (acción por pantalla, sim/actions.cjs) y now (reloj, para probarlo sin red).
async function correr({ sha, call, db, store, launch, perform, now = () => new Date() }) {
  const { date, minute } = local(now())
  check(minute >= 540 && minute < 1320, 'Fuera del horario de la prueba (09:00 a 22:00 de Chile)')
  const controls = await call('sim_isolation_check', {})
  check(
    Array.isArray(controls) &&
      controls.length === 8 &&
      controls.every((x) => x?.ok === true && x.comprobacion) &&
      new Set(controls.map((x) => x.comprobacion)).size === 8,
  )
  const p_owner = require('node:crypto').randomUUID()
  check((await call('sim_lock', { p_owner, p_minutes: 30 })) === true, 'Motor ocupado')
  const evidencia = { prueba: 'cierre-publicada', date, sha, pasos: {}, archivos: [] }
  try {
    check((await call('sim_day_closed', { p_jornada: date })) === false, 'La jornada ya cerró')
    check((await db.leftovers()) === 0, 'Quedan datos de una prueba anterior')
    const antes = await call('sim_metrics', { p_jornada: date })
    check(antes?.jornada === date, 'Cifras del día no disponibles')
    let browser, error
    const save = (paso) => async (tag, bytes) => {
      const path = 'prueba-cierre/' + date + '/' + paso + '-' + tag + '.png'
      await store('evidencias', path, bytes, 'image/png')
      evidencia.archivos.push(path)
    }
    const base = { day: 0, date, actor, job, index: 0 }
    try {
      browser = await launch()
      await perform(browser, { ...base, type: 'alta' }, save('alta'))
      evidencia.pasos.alta = 'terminada'
      await perform(browser, { ...base, type: 'publicar' }, save('publicar'))
      const publicada = await db.findJob()
      check(publicada?.status === 'published', 'publicación')
      evidencia.pasos.publicar = 'terminada'
      const durante = await call('sim_metrics', { p_jornada: date })
      await perform(browser, { ...base, type: 'cerrar' }, save('cerrar'))
      const cerrada = await db.findJob()
      check(cerrada?.status === 'closed' && !!cerrada.closed_at, 'cierre')
      const despues = await call('sim_metrics', { p_jornada: date })
      evidencia.contador = despues.procesos_cerrados - durante.procesos_cerrados
      check(evidencia.contador === 1, 'contador de cierres')
      evidencia.pasos.cerrar = 'terminada'
    } catch (err) {
      error = err
    } finally {
      await browser?.close().catch(() => {})
      // Se borra siempre, también si algo falló
      try {
        await db.cleanup()
        evidencia.limpieza = (await db.leftovers()) === 0 ? 'completa' : 'incompleta'
      } catch {
        evidencia.limpieza = 'fallida'
      }
    }
    const final = await call('sim_metrics', { p_jornada: date })
    evidencia.cifras_restauradas = iguales(antes, final)
    evidencia.resultado = error
      ? 'fallida: ' + motivo(error)
      : evidencia.limpieza === 'completa' && evidencia.cifras_restauradas
        ? 'terminada'
        : 'fallida: limpieza'
    await store(
      'evidencias',
      'prueba-cierre/' + date + '.json',
      Buffer.from(JSON.stringify(evidencia)),
      'application/json',
    )
    return evidencia
  } finally {
    await call('sim_unlock', { p_owner })
  }
}

// Consultas de servicio sobre la empresa desechable. Solo tocan filas de SIM PRUEBA CIERRE c951.
function servicio(admin, ok) {
  const empresas = async () =>
    ok(admin.from('companies').select('id,owner_id').eq('display_name', actor.name))
  const usuario = async () => {
    const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 })
    if (error) throw Error('Vinka usuarios')
    return data.users.filter((u) => u.email === email)
  }
  return {
    findJob: async () => {
      const ids = (await empresas()).map((c) => c.id)
      if (ids.length !== 1) return null
      const rows = await ok(
        admin.from('jobs').select('id,status,closed_at').eq('company_id', ids[0]).eq('title', job.title),
      )
      return rows.length === 1 ? rows[0] : null
    },
    leftovers: async () => {
      const ids = (await empresas()).map((c) => c.id)
      const jobs = await ok(admin.from('jobs').select('id').eq('title', job.title))
      return ids.length + jobs.length + (await usuario()).length
    },
    cleanup: async () => {
      const cs = await empresas()
      const ids = cs.map((c) => c.id)
      if (ids.length) {
        await ok(admin.from('jobs').delete().in('company_id', ids).select('id'))
        await ok(admin.from('companies').delete().in('id', ids).select('id'))
      }
      for (const u of await usuario()) {
        const { error } = await admin.auth.admin.deleteUser(u.id)
        if (error) throw Error('Vinka usuario')
      }
    },
  }
}

module.exports = { authorize, correr, servicio, actor, job, RAMA, CIFRAS }
