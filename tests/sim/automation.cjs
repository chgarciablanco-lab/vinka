const test = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { scheduled, windows, authorize, programado } = require('../../sim/schedule.cjs')
const { batch, coverage, reconcile } = require('../../sim/recovery.cjs')
const { once } = require('../../sim/run.cjs')
const { plan, profiles } = require('../../sim/plan.cjs')
const { pdf } = require('../../sim/pdf.cjs')
const sha = 'a'.repeat(40)
const env = {
  GITHUB_EVENT_NAME: 'schedule',
  GITHUB_REF: 'refs/heads/main',
  GITHUB_SHA: 'b'.repeat(40),
  SIM_COMMIT: sha,
  SIM_MONTH_ENABLED: 'AUTORIZADO',
}
const start = '2027-01-04'
const date = (t) => new Date('2027-01-05T' + t + ':00-03:00')
test('programado valida el código descargado, no el SHA de main', () => {
  assert.equal(authorize(env, sha, 'auto'), sha)
  for (const patch of [
    { SIM_COMMIT: sha.slice(0, 7) },
    { SIM_MONTH_ENABLED: '' },
    { GITHUB_REF: 'refs/heads/otra' },
    { SIM_COMMIT: env.GITHUB_SHA },
  ])
    assert.throws(() => authorize({ ...env, ...patch }, sha, 'auto'))
  assert.throws(() => authorize(env, sha, 'ensayo'))
})
test('permisos separados, el ensayo no activa el mes', () => {
  const m = {
    ...env,
    GITHUB_EVENT_NAME: 'workflow_dispatch',
    GITHUB_REF: 'refs/heads/sim/motor-ats',
    GITHUB_SHA: sha,
    SIM_MONTH_ENABLED: '',
    SIM_ENABLED: 'AUTORIZADO',
  }
  assert.equal(authorize(m, sha, 'ensayo'), sha)
  for (const mode of ['auto', 'actividad', 'cierre', 'otro'])
    assert.throws(() => authorize(m, sha, mode))
  assert.throws(() =>
    authorize({ ...m, GITHUB_SHA: env.GITHUB_SHA }, sha, 'ensayo'),
  )
})
test('cada franja tiene varios disparos y se valida antes de recibir secretos', () => {
  const y = readFileSync(__dirname + '/../../.github/workflows/sim.yml', 'utf8')
  // El calendario vive en la base: los cron de pg_cron deben ser exactamente las claves de la tabla de franjas
  const sql = readFileSync(__dirname + '/../../infra/simulador/sim_schema.sql', 'utf8')
  const lista = sql.match(/foreach c in array array\[([^\]]+)\]/)
  assert.ok(lista, 'falta la lista de disparos en sim_schema.sql')
  const crons = [...lista[1].matchAll(/'([^']+)'/g)].map((m) => m[1])
  assert.deepEqual([...crons].sort(), [...windows.keys()].sort())
  assert.equal(new Set(crons).size, crons.length)
  const counts = [0, 0, 0, 0, 0]
  for (const cron of crons) {
    const [mins, h] = cron.split(' ')
    for (const m of mins.split(',')) {
      // Los cron están en UTC: el disparo exacto se evalúa como instante UTC (Chile UTC−3 en enero)
      const task = scheduled(
        start,
        cron,
        new Date('2027-01-05T' + h.padStart(2, '0') + ':' + m.padStart(2, '0') + ':00Z'),
      )
      counts[(task.slot ?? -1) + 1]++
    }
  }
  assert.ok(counts.every((x) => x >= 2))
  assert.ok(
    y.includes('git merge-base --is-ancestor') &&
      y.indexOf('git rev-parse HEAD') < y.indexOf('secrets.'),
  )
})
test('retraso no cambia la franja, respeta límites e invierno chileno', () => {
  assert.equal(scheduled(start, '35 11 * * *', date('11:45')).slot, 0)
  assert.equal(scheduled(start, '3 11 * * *', date('09:10')).date, start)
  assert.throws(() => scheduled(start, '35 17 * * *', date('09:10')))
  assert.throws(() => scheduled(start, '5 22 * * *', date('23:30')))
  assert.equal(
    scheduled(start, '35 11 * * *', new Date('2027-02-03T12:00Z')),
    null,
  )
  assert.equal(
    scheduled(start, '3 11 * * *', new Date('2027-02-03T11:06Z')).date,
    '2027-02-02',
  )
  assert.equal(
    scheduled('2027-06-01', '35 11 * * *', new Date('2027-06-02T12:36Z')).slot,
    0,
  )
})
const { events } = plan(start)
const example = events.find((e) => e.type === 'proceso')
const { actor, job } = example
const event = (type) => ({ ...example, type })
const data = {
  companies: [{ id: 'co', owner_id: 'u', verification_status: 'verified' }],
  profiles: [{ id: 'u' }],
  subscriptions: [{}],
  advisors: [{}],
  jobs: [{ id: 'j', status: 'draft' }],
  external_applicants: profiles(job).map((p, i) => ({
    id: 'p' + i,
    email: p.email,
    stage: 'contratado',
  })),
  external_interviews: [{}],
  assessments: [{ id: 'a' }],
  assessment_candidates: [{ id: 'c' }],
  assessment_reports: [{ id: 'r' }],
}
const read =
  (over = {}) =>
  async (t, fields, filters) => {
    assert.ok(Object.values(filters).every((x) => x !== undefined))
    if (t === 'companies') assert.equal(filters.display_name, actor.name)
    if (t === 'jobs')
      assert.deepEqual(filters, { company_id: 'co', title: job.title })
    if (t === 'external_applicants')
      assert.deepEqual(filters, { company_id: 'co', job_id: 'j' })
    return over[t] ?? data[t]
  }
test('reconoce los efectos comprobados sin repetir las escrituras', async () => {
  for (const type of [
    'alta',
    'proceso',
    'importar',
    'entrevista',
    'informe',
    'contratar',
  ]) {
    assert.equal(await reconcile(event(type), read()), 'done')
  }
  assert.equal(await reconcile(event('cerrar'), read()), 'omit')
  assert.equal(
    await reconcile(
      event('cerrar'),
      read({ jobs: [{ id: 'j', status: 'closed' }] }),
    ),
    'done',
  )
})
test('no dar por válidas operaciones parciales o ambiguas', async () => {
  for (const [type, over] of [
    ['proceso', { jobs: [{}, {}] }],
    ['alta', { profiles: [] }],
    ['importar', { external_applicants: [] }],
    ['informe', { assessment_reports: [] }],
    ['entrevista', { external_interviews: [{}, {}] }],
    ['duplicado', {}],
    ['cerrar', { jobs: [{ id: 'j', status: 'published' }] }],
  ]) {
    assert.equal(await reconcile(event(type), read(over)), 'pending')
  }
})
test('corte después de guardar: concilia sin otra escritura e identifica el intento', async () => {
  let finish
  const call = async (n, args) => {
    if (n === 'sim_journal_begin')
      return { new: false, status: 'iniciada', attempts: 1 }
    assert.equal(n, 'sim_journal_finish')
    finish = args
  }
  assert.ok(
    await once(call, example, 'run', assert.fail, (e) => reconcile(e, read())),
  )
  assert.equal(finish.p_status, 'terminada')
  assert.equal(finish.p_detail.conciliada, true)
  assert.equal(
    await once(call, example, 'run', assert.fail, async () => 'pending'),
    false,
  )
})
test('lecturas se recuperan una sola vez y nunca se repite un alta', async () => {
  let executions = 0
  for (const type of ['retorno', 'tablero', 'alta']) {
    for (const attempts of [1, 2]) {
      const call = async (n) =>
        n === 'sim_journal_begin'
          ? { new: false, status: 'fallida', attempts }
          : 2
      const ok = await once(
        call,
        event(type),
        'run',
        async () => {
          executions++
        },
        async () => 'retry',
      )
      assert.equal(ok, attempts === 1 && type !== 'alta')
    }
  }
  assert.equal(executions, 2)
})
test('30 días con ventanas perdidas y disparos dobles, sin duplicar', async () => {
  const keys = new Set()
  const call = async (n, a) => {
    if (n === 'sim_journal_begin')
      return { new: !keys.has(a.p_key), status: 'terminada' }
    assert.equal(n, 'sim_journal_finish')
  }
  const exec = (e) =>
    once(call, e, 'r', async () => {
      assert.ok(!keys.has(e.key))
      keys.add(e.key)
    })
  for (let day = 1; day <= 30; day++) {
    for (const slot of [1, 3, 3])
      assert.equal(await batch(events, day, slot, exec), 0)
    assert.equal(keys.size, events.filter((e) => e.day <= day).length)
  }
})
test('no avanzar con dependencias fallidas y mostrar lo ausente en el PDF', async () => {
  const list = ['alta', 'proceso', 'importar'].map((type, slot) => ({
    ...example,
    key: type,
    type,
    slot,
  }))
  const ran = []
  assert.equal(
    await batch(list, example.day, 3, async (e) => {
      ran.push(e.type)
      return false
    }),
    1,
  )
  assert.deepEqual(ran, ['alta'])
  const rows = coverage(list, example.day, [
    { key: 'alta', action: 'alta', status: 'fallida' },
  ])
  assert.equal(rows.filter((r) => r.status === 'sin ejecutar').length, 2)
  const file = pdf({ jornada: start, cv_dia: 0 }, [], [], rows, 1)
  assert.ok(file.toString('latin1').includes('Sin ejecutar: 2'))
})

test('el paso real de Bash valida ascendencia, SHA, rama y autorizaciones', () => {
  const fs = require('node:fs'),
    { execFileSync, spawnSync } = require('node:child_process')
  const dir = fs.mkdtempSync(
    require('node:path').join(require('node:os').tmpdir(), 'vinka-check-'),
  )
  try {
    const y = readFileSync(
      __dirname + '/../../.github/workflows/sim.yml',
      'utf8',
    )
    const code = y
      .split('        run: |\n')[1]
      .split('\n      - ')[0]
      .replace(/^          /gm, '')
    assert.ok(code.includes('git merge-base'))
    const git = (...args) =>
      execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim()
    git('init', '-q')
    fs.mkdirSync(dir + '/sim')
    fs.writeFileSync(dir + '/sim/schedule.cjs', 'test')
    git('add', '.')
    function commit(name) {
      git(
        '-c',
        'user.name=Test',
        '-c',
        'user.email=sim@example.com',
        'commit',
        '-qm',
        name,
        '--allow-empty',
      )
      return git('rev-parse', 'HEAD')
    }
    const pin = commit('aprobado')
    const current = commit('mas reciente')
    git('checkout', '-q', '--orphan', 'other')
    const other = commit('sin relacion')
    assert.notEqual(pin, other)
    const base = {
      ...env,
      GITHUB_SHA: other,
      SIM_COMMIT: pin,
      FASE: 'auto',
      SIM_ENABLED: '',
      PROGRAMADO: '1',
    }
    const manual = {
      GITHUB_EVENT_NAME: 'workflow_dispatch',
      GITHUB_REF: 'refs/heads/sim/motor-ats',
      GITHUB_SHA: current,
      SIM_COMMIT: current,
      FASE: 'ensayo',
      SIM_ENABLED: 'AUTORIZADO',
      PROGRAMADO: '',
    }
    for (const [ok, patch] of [
      [true, {}],
      [false, { SIM_COMMIT: other }],
      [false, { SIM_COMMIT: pin.slice(0, 7) }],
      [false, { SIM_MONTH_ENABLED: '' }],
      [true, manual],
      [false, { ...manual, SIM_ENABLED: '' }],
      [false, { ...manual, SIM_COMMIT: pin }],
      [false, { ...manual, GITHUB_REF: 'refs/heads/main' }],
      // Partida desde la base: workflow_dispatch marcado como programado, mismas reglas que el schedule
      [true, { GITHUB_EVENT_NAME: 'workflow_dispatch' }],
      [false, { GITHUB_EVENT_NAME: 'workflow_dispatch', SIM_MONTH_ENABLED: '' }],
      [false, { GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REF: 'refs/heads/otra' }],
      [false, { GITHUB_EVENT_NAME: 'workflow_dispatch', SIM_COMMIT: other }],
    ]) {
      git('checkout', '-q', '--detach', current)
      const values = { ...base, ...patch }
      const p = spawnSync('bash', ['-c', code], {
        cwd: dir,
        env: { ...process.env, ...values },
        encoding: 'utf8',
      })
      assert.equal(p.status === 0, ok, p.stderr)
      if (ok) assert.equal(git('rev-parse', 'HEAD'), values.SIM_COMMIT)
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('La comprobación previa del horario funciona sin npm ci y rechaza una franja desconocida', () => {
  const { spawnSync } = require('node:child_process')
  const fs = require('node:fs')
  const path = require('node:path')
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'sim-cron-'))
  try {
    fs.mkdirSync(path.join(dir, 'sim'))
    for (const file of ['schedule.cjs', 'plan.cjs'])
      fs.copyFileSync(path.resolve(__dirname, '../../sim', file), path.join(dir, 'sim', file))
    const yaml = readFileSync(__dirname + '/../../.github/workflows/sim.yml', 'utf8')
    const cmd = yaml.match(/node -e "([^"]*windows\.has[^"]*)"/)[1]
    const probe = (cron) => spawnSync(process.execPath, ['-e', cmd], {
      cwd: dir, env: { SIM_CRON: cron }, encoding: 'utf8',
    })
    for (const cron of windows.keys()) {
      const result = probe(cron)
      assert.equal(result.status, 0, result.stderr)
    }
    assert.equal(probe('incorrecto').status, 1)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
test('la partida desde la base sigue las mismas reglas que un schedule', () => {
  const d = { ...env, GITHUB_EVENT_NAME: 'workflow_dispatch', SIM_PROGRAMADO: '1' }
  assert.ok(programado(d) && programado(env))
  assert.ok(!programado({ ...d, SIM_PROGRAMADO: '' }))
  assert.ok(!programado({ ...d, GITHUB_EVENT_NAME: 'push' }))
  // Desde main, fase auto y versión fijada: igual que un schedule
  assert.equal(authorize(d, sha, 'auto'), sha)
  for (const patch of [
    { SIM_MONTH_ENABLED: '' },
    { GITHUB_REF: 'refs/heads/sim/motor-ats' },
    { SIM_COMMIT: 'c'.repeat(40) },
  ])
    assert.throws(() => authorize({ ...d, ...patch }, sha, 'auto'))
  for (const mode of ['actividad', 'cierre', 'ensayo'])
    assert.throws(() => authorize(d, sha, mode))
  // Un lanzamiento manual desde main sin marca de programada no pasa
  assert.throws(() => authorize({ ...d, SIM_PROGRAMADO: '' }, sha, 'auto'))
})
test('el flujo marca como programada solo la partida en main con fase auto y disparo', () => {
  const y = readFileSync(__dirname + '/../../.github/workflows/sim.yml', 'utf8')
  const P = "(github.event_name == 'schedule' || (github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main' && inputs.fase == 'auto' && inputs.disparo != ''))"
  assert.ok(y.includes('PROGRAMADO: ${{ ' + P + " && '1' || '' }}"))
  assert.ok(y.includes("ref: ${{ " + P + " && 'refs/heads/sim/motor-ats' || github.sha }}"))
  assert.ok(y.includes('SIM_CRON: ${{ github.event.schedule || inputs.disparo }}'))
  assert.ok(y.includes('if [[ "$PROGRAMADO" == 1 ]]; then'))
  assert.ok(y.includes('SIM_PROGRAMADO: ${{ env.PROGRAMADO }}'))
  assert.ok(!/GITHUB_EVENT_NAME" == schedule/.test(y))
})
test('ningún flujo del simulador tiene disparo nativo; el respaldo lo lanza la base', () => {
  for (const f of ['sim.yml', 'sim-respaldo.yml']) {
    const y = readFileSync(__dirname + '/../../.github/workflows/' + f, 'utf8')
    const on = y.split('\njobs:')[0]
    assert.ok(!/^\s*schedule:/m.test(on) && !/^\s*- cron:/m.test(on), f + ' no debe tener schedule')
    assert.ok(/^\s*workflow_dispatch:/m.test(on), f + ' conserva el lanzamiento manual')
  }
  const sql = readFileSync(__dirname + '/../../infra/simulador/sim_schema.sql', 'utf8')
  assert.ok(sql.includes("cron.schedule('sim_disparo_respaldo', '50 2 * * *', 'select sim.disparar(''respaldo'')')"))
})
