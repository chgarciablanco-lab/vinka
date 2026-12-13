const test = require('node:test'),
  assert = require('node:assert/strict')
const { plan, profiles, cv } = require('../../sim/plan.cjs')
const { pdf } = require('../../sim/pdf.cjs')
const { once, config } = require('../../sim/run.cjs')
const p = plan('2027-01-04')
test('aislamiento obligatorio antes de conectar', () => {
  for (const env of [
    {},
    { SIM_ENABLED: 'AUTORIZADO', SIM_WEB_URL: 'https://example.org' },
  ])
    assert.throws(() => config(env))
})
test('plan estable, identidades sintéticas y dependencias', () => {
  assert.deepEqual(plan('2027-01-04'), p)
  assert.notDeepEqual(plan('2027-01-04', 43), p)
  assert.equal(p.agents.length, 22)
  assert.equal(p.jobs.length, 45)
  const all = p.jobs.flatMap(profiles)
  assert.equal(new Set(all.map((x) => x.email)).size, 430)
  assert.ok(all.every((x) => x.email.endsWith('@example.com')))
  assert.equal(cv(all[0]).subarray(0, 4).toString(), '%PDF')
  assert.equal(new Set(p.events.map((x) => x.key)).size, p.events.length)
  for (const e of p.events) assert.ok(e.day >= e.actor.day && e.day <= 30)
})
test('sin doble escritura ni reintentos ambiguos', async () => {
  let n = 0
  for (const status of ['terminada', 'iniciada', 'fallida']) {
    const res = await once(
      async () => ({ new: false, status }),
      p.events[0],
      'x',
      () => n++,
    )
    assert.equal(res, status === 'terminada')
  }
  assert.equal(n, 0)
})
test('error privado y finalización registrada', async () => {
  let last
  const call = async (n, args) => {
    last = args
    return { new: true }
  }
  assert.equal(
    await once(call, p.events[0], 'x', () => {
      throw Error('no divulgar')
    }),
    false,
  )
  assert.equal(last.p_status, 'fallida')
  assert.ok(!JSON.stringify(last).includes('no divulgar'))
})
test('PDF sin opiniones y con discrepancias', () => {
  const m = { jornada: '2027-01-04', cv_dia: 0 },
    h = [{ jornada: m.jornada, datos: m }]
  for (const o of [
    [],
    [1, 8].map((nota, i) => ({
      assistant: ['gemini', 'claude'][i],
      resumen: 'Demo',
      notas: { estabilidad: { nota, justificacion: 'Muestra de prueba' } },
    })),
  ]) {
    const file = pdf(m, h, o, [], 1)
    assert.equal(file.subarray(0, 4).toString(), '%PDF')
    if (process.env.TEST_PDF)
      require('node:fs').writeFileSync(process.env.TEST_PDF, file)
  }
})
test('reloj de Chile y último cierre', () => {
  const { due } = require('../../sim/calendar.cjs')
  assert.equal(due('2027-01-04', new Date('2027-01-04T11:00Z')), null)
  assert.equal(due('2027-01-04', new Date('2027-01-04T12:00Z')).slot, 0)
  assert.equal(
    due('2027-01-04', new Date('2027-02-03T11:00Z')).date,
    '2027-02-02',
  )
  assert.equal(due('2027-01-04', new Date('2027-02-03T12:00Z')), null)
})
test('100 calendarios, sin identidades duplicadas ni fichas negativas', () => {
  for (let seed = 0; seed < 100; seed++) {
    const x = plan('2027-01-09', seed)
    assert.equal(
      x.jobs.reduce((n, j) => n + j.count, 0),
      430,
    )
    assert.ok(x.jobs.every((j) => j.count > 0))
    assert.equal(new Set(x.events.map((e) => e.key)).size, x.events.length)
  }
})

const { guarded, snapshot } = require('../../sim/run.cjs')
const start = '2027-01-04',
  date = '2027-01-06'
const controls = Array.from({ length: 8 }, (_, i) => ({
  comprobacion: 'control ' + i,
  ok: true,
}))
const inputs = { seed: 42, start, date, close: false }
function mock(overrides = {}, log = []) {
  return async (name, params) => {
    log.push({ name, params })
    const data = {
      sim_isolation_check: controls,
      sim_lock: true,
      sim_unlock: null,
      sim_day_closed: false,
      sim_runs_consistent: true,
      ...overrides,
    }
    assert.ok(Object.hasOwn(data, name), name)
    return data[name]
  }
}
test('ocho controles distintos y positivos antes de reservar', async () => {
  for (const values of [
    null,
    controls.slice(1),
    controls.map(() => controls[0]),
    [...controls.slice(1), { ok: false, comprobacion: 'otro' }],
  ]) {
    const log = []
    await assert.rejects(
      guarded(mock({ sim_isolation_check: values }, log), inputs, () =>
        assert.fail(),
      ),
      /aislamiento/,
    )
    assert.equal(log.length, 1)
  }
})
test('bloqueo ocupado no se libera por otro proceso', async () => {
  const log = []
  await assert.rejects(
    guarded(mock({ sim_lock: false }, log), inputs, () => assert.fail()),
    /aislamiento/,
  )
  assert.deepEqual(
    log.map((x) => x.name),
    ['sim_isolation_check', 'sim_lock'],
  )
})
test('libera su propia reserva aun si falla el informe', async () => {
  const log = []
  await assert.rejects(
    guarded(
      mock({ sim_day_closed: true }, log),
      { ...inputs, close: true },
      () => {
        throw Error('PDF')
      },
    ),
    /PDF/,
  )
  assert.equal(log.at(-1).name, 'sim_unlock')
  assert.ok(log[1].params.p_owner)
  assert.equal(log.at(-1).params.p_owner, log[1].params.p_owner)
})
test('impide mezclar campañas, alterar un día cerrado o informar sin cierre', async () => {
  for (const [close, values] of [
    [false, { sim_runs_consistent: false }],
    [false, { sim_day_closed: true }],
    [true, {}],
    [false, { sim_day_closed: null }],
  ]) {
    const log = []
    await assert.rejects(
      guarded(mock(values, log), { ...inputs, close }, () => assert.fail()),
      /aislamiento/,
    )
    assert.equal(log.at(-1).name, 'sim_unlock')
  }
})
test('informe basado solo en cifras congeladas de la fecha exacta', async () => {
  const m = { jornada: date, cv_dia: 8 }
  const data = {
    sim_daily_stats: [{ jornada: date, datos: m }],
    sim_opinions: [],
    sim_journal_day: [],
  }
  const result = await snapshot(mock(data), start, date, 3)
  assert.deepEqual(result.m, m)
  await assert.rejects(
    snapshot(mock(data), start, '2027-01-07', 4),
    /aislamiento/,
  )
})
test('borrador omitido queda registrado y no se reejecuta', async () => {
  let status
  const call = async (n, a) => {
    if (n === 'sim_journal_begin') return { new: !status, status }
    status = a.p_status
  }
  assert.ok(
    await once(call, p.events[0], 'x', () => ({ no_evaluable: 'borrador' })),
  )
  assert.equal(status, 'omitida')
  assert.ok(await once(call, p.events[0], 'x', () => assert.fail()))
})
test('informe automático entre las 07:30 y antes de las 08:20 de Santiago', () => {
  const { due } = require('../../sim/calendar.cjs')
  assert.equal(due(start, new Date('2027-01-05T10:30Z')).date, start)
  assert.equal(due(start, new Date('2027-01-05T11:20Z')), null)
})
test('todas las organizaciones y fichas se identifican como SIM', () => {
  assert.ok(p.agents.every((a) => a.name.startsWith('SIM ')))
  assert.ok(p.jobs.flatMap(profiles).every((x) => x.name.includes(' SIM ')))
})
test('ensayo del Día 0: cohorte desechable separada del mes', () => {
  const { ensayo } = require('../../sim/ensayo.cjs')
  const { rut } = require('../../sim/actions.cjs')
  const e = ensayo('2026-12-13')
  assert.deepEqual(ensayo('2026-12-13'), e)
  assert.ok(e.events.every((x) => x.day === 0 && x.date === '2026-12-13'))
  assert.equal(new Set(e.events.map((x) => x.key)).size, e.events.length)
  const tipos = new Set(e.events.map((x) => x.type))
  for (const t of ['alta', 'proceso', 'importar', 'duplicado', 'tablero', 'entrevista', 'informe', 'contratar', 'cerrar', 'retorno'])
    assert.ok(tipos.has(t), t)
  assert.ok(e.agents.every((a) => a.name.startsWith('SIM ENSAYO ')))
  assert.ok(e.jobs.every((j) => j.title.includes('SIM ENSAYO')))
  assert.ok(e.jobs.flatMap(profiles).every((x) => x.name.includes('SIM') && x.email.endsWith('@example.com')))
  // Ningún RUT ni correo del ensayo coincide con los del mes, en 100 calendarios
  const ruts = new Set(e.agents.map(rut))
  const correos = new Set(e.jobs.flatMap(profiles).map((x) => x.email))
  for (let s = 0; s < 100; s++) {
    const m = plan('2027-01-04', s)
    assert.ok(m.agents.every((a) => !ruts.has(rut(a)) && !e.agents.some((b) => b.id === a.id)))
    assert.ok(m.jobs.flatMap(profiles).every((x) => !correos.has(x.email)))
  }
  // Las altas van antes que cualquier acción de su actor
  for (const a of e.agents) {
    const i = e.events.findIndex((x) => x.actor.id === a.id)
    assert.equal(e.events[i].type, 'alta')
  }
})
test('ensayo: controles, campaña no iniciada, sin corrida mensual e informe privado', async () => {
  const { correr } = require('../../sim/ensayo.cjs')
  const ok8 = Array.from({ length: 8 }, (_, i) => ({ ok: true, comprobacion: 'c' + i }))
  const base = (over = {}) => {
    const calls = [], stored = []
    const call = async (n, a) => {
      calls.push(n)
      if (n === 'sim_isolation_check') return over.controls || ok8
      if (n === 'sim_lock') return true
      if (n === 'sim_runs_consistent') {
        assert.deepEqual(a, { p_seed: -1, p_start: '1900-01-01' })
        return over.started ? false : true
      }
      if (n === 'sim_journal_day') return [{ key: 'k', status: 'terminada' }]
      if (n === 'sim_metrics') return { jornada: '2026-12-13', cv_dia: 5 }
      if (n === 'sim_journal_begin') {
        assert.equal(a.p_run, null)
        assert.equal(a.p_day, 0)
        return { new: true }
      }
    }
    let closed = false
    return {
      calls, stored, get closed() { return closed },
      deps: {
        date: '2026-12-13', sha: 'x', call,
        once: require('../../sim/run.cjs').once,
        store: async (b, p) => stored.push(b + '/' + p),
        launch: async () => ({ close: async () => { closed = true } }),
        act: async (br, e, save) => {
          if (over.fail === e.type) throw Error('x')
          if (e.type === 'proceso') await save('resultado', Buffer.from('png'))
          return {}
        },
      },
    }
  }
  const t = base()
  const r = await correr(t.deps)
  assert.equal(r.fallidas, 0)
  assert.ok(!t.calls.includes('sim_run'), 'no registra corrida mensual')
  assert.ok(t.calls.includes('sim_unlock') && t.closed)
  assert.ok(t.stored.includes('informes/ensayo-2026-12-13.pdf'))
  assert.ok(t.stored.includes('evidencias/ensayo-2026-12-13.json'))
  assert.ok(t.stored.some((x) => x.startsWith('evidencias/ensayo/2026-12-13/')))
  assert.ok(!t.stored.some((x) => /^informes\/\d{4}-\d\d-\d\d\.pdf$/.test(x)), 'no ocupa el nombre del informe diario')
  const f = base({ fail: 'informe' })
  assert.equal((await correr(f.deps)).fallidas, 2)
  assert.ok(f.stored.includes('informes/ensayo-2026-12-13.pdf'), 'informa aunque haya fallos')
  const s = base({ started: true })
  await assert.rejects(correr(s.deps), /ya comenzó/)
  assert.ok(!s.calls.includes('sim_journal_begin') && s.calls.includes('sim_unlock'))
  const c = base({ controls: ok8.slice(1) })
  await assert.rejects(correr(c.deps))
  assert.ok(!c.calls.includes('sim_lock'))
})

test('repetir el Día 0 solo reintenta un retorno fallido una vez', async () => {
  const { events } = require('../../sim/ensayo.cjs').ensayo('2026-12-13')
  const previous = { files: ['fallo.png'], ms: 13944 }
  const retried = [], executed = []
  let finish
  const call = async (name, args) => {
    if (name === 'sim_journal_begin') {
      const failed = args.p_actor === 'e902' && args.p_action === 'retorno'
      return { new: false, status: failed ? 'fallida' : 'terminada', attempts: 1, detail: previous }
    }
    if (name === 'sim_journal_retry') {
      retried.push(args.p_key)
      return 2
    }
    assert.equal(name, 'sim_journal_finish')
    finish = args
  }
  for (const e of events) {
    assert.ok(await once(call, e, null, async () => { executed.push(e.key) }))
  }
  assert.deepEqual(executed, ['0:e902:retorno:0'])
  assert.deepEqual(retried, executed)
  assert.equal(finish.p_status, 'terminada')
  assert.deepEqual(finish.p_detail.primer_intento, previous)
})
test('no reintentar escrituras, acciones ambiguas, segundos fallos ni el mes', async () => {
  for (const [type, day, status, attempts] of [
    ['alta', 0, 'fallida', 1],
    ['contratar', 0, 'fallida', 1],
    ['retorno', 0, 'iniciada', 1],
    ['retorno', 0, 'fallida', 2],
    ['retorno', 1, 'fallida', 1],
  ]) {
    const call = async name => {
      assert.equal(name, 'sim_journal_begin')
      return { new: false, status, attempts }
    }
    assert.equal(await once(call, { ...p.events[0], type, day }, day ? 'run' : null, assert.fail), false)
  }
})
