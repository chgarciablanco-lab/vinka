const { assertSimulator } = require('../infra/simulador/guard.cjs')
const { plan, hash, dateAt } = require('./plan.cjs')
const { ref, web, db, client, ok, rpc, ui, perform } = require('./actions.cjs')
const { local, scheduled, authorize } = require('./schedule.cjs')
const { reader, reconcile, coverage, batch } = require('./recovery.cjs')
const { execFileSync } = require('node:child_process')
const { randomUUID } = require('node:crypto')
const { chromium } = require('playwright-core')
const { pdf } = require('./pdf.cjs')
const check = (v) => {
  if (!v) throw Error('Configuración o aislamiento inválido')
}
function config(env, mode) {
  check(
    env.SIM_EXPECTED_REF === ref &&
      env.SIM_SUPABASE_URL === db &&
      env.SIM_WEB_URL === web,
  )
  assertSimulator(env)
  check(
    env.SIM_PASSWORD_SEED?.length >= 32 &&
      env.SIM_ANON_KEY &&
      env.SIM_SERVICE_ROLE_KEY,
  )
  const head = execFileSync('git', ['rev-parse', 'HEAD'], {
    encoding: 'utf8',
  }).trim()
  // La prueba única de cierre tiene su propia autorización y su propia rama (sim/prueba-cierre.cjs)
  return mode === 'prueba-cierre'
    ? require('./prueba-cierre.cjs').authorize(env, head)
    : authorize(env, head, mode)
}
async function once(call, e, run, execute, inspect) {
  const p_key = e.key
  const r = await call('sim_journal_begin', {
    p_key,
    p_run: run,
    p_day: e.day,
    p_actor: e.actor.id,
    p_action: e.type,
    p_method: ui.includes(e.type) ? 'navegador' : 'api',
  })
  if (!r.new) {
    if (['terminada', 'omitida'].includes(r.status)) return true
    const dayZero =
      run === null &&
      e.day === 0 &&
      e.type === 'retorno' &&
      r.status === 'fallida'
    if (!dayZero) {
      if (
        !inspect ||
        !run ||
        e.day < 1 ||
        !['iniciada', 'fallida'].includes(r.status)
      )
        return false
      const verdict = await inspect(e)
      if (verdict === 'done' || verdict === 'omit') {
        await call('sim_journal_finish', {
          p_key,
          p_status: verdict === 'done' ? 'terminada' : 'omitida',
          p_detail: {
            conciliada: true,
            estado_previo: r.status,
            ...(verdict === 'omit'
              ? { no_evaluable: 'Borrador interno sin cierre en la interfaz' }
              : {}),
          },
          p_error: null,
        })
        return true
      }
      if (verdict !== 'retry' || !['retorno', 'tablero'].includes(e.type))
        return false
    }
    if (r.attempts !== 1 || (await call('sim_journal_retry', { p_key })) !== 2)
      return false
  }
  const files = [],
    start = Date.now()
  let result, error
  try {
    result = await execute(files)
  } catch (err) {
    error =
      err.name === 'TimeoutError'
        ? 'tiempo agotado'
        : /^Vinka [A-Z0-9]+$/.test(err.message)
          ? err.message
          : 'revisar evidencia'
  }
  await call('sim_journal_finish', {
    p_key,
    p_status: error
      ? 'fallida'
      : result?.no_evaluable
        ? 'omitida'
        : 'terminada',
    p_detail: {
      ...result,
      files,
      ms: Date.now() - start,
      ...(!r.new ? { primer_intento: r.detail } : {}),
    },
    p_error: error || null,
  })
  return !error
}
async function main(env) {
  const sha = config(env, process.argv[2])
  if (process.argv[2] === 'ensayo') return ensayoMain(env, sha)
  if (process.argv[2] === 'prueba-cierre') return pruebaCierreMain(env, sha)
  check(/^-?\d+$/.test(env.SIM_SEED || ''))
  const start = env.SIM_START,
    seed = Number(env.SIM_SEED),
    { events } = plan(start, seed)
  const now = new Date(),
    { date: today, minute } = local(now)
  const auto = process.argv[2] === 'auto'
  const programmed = require('./schedule.cjs').programado(env)
  const task = programmed
    ? scheduled(start, env.SIM_CRON, now)
    : auto
      ? require('./calendar.cjs').due(start, now)
      : null
  if (programmed && !task) {
    console.log('Fuera de los 30 días y su último informe.')
    return
  }
  check(!auto || task)
  const close = auto ? task.mode === 'cierre' : process.argv[2] === 'cierre'
  if (!close) delete env.GEMINI_API_KEY
  const date = auto ? task.date : close ? dateAt(today, -1) : today
  check(close || minute < 1350)
  const day = 1 + (Date.parse(date) - Date.parse(start)) / 86400000
  check(day >= 1 && day <= 30)
  const slot = auto ? task.slot : Number(env.SIM_SLOT)
  check(close || [0, 1, 2, 3].includes(slot))
  const admin = client(env.SIM_SERVICE_ROLE_KEY)
  const call = (n, p) => rpc(admin, n, p)
  return guarded(call, { seed, start, date, close }, async () => {
    let browser
    try {
      const store = (bucket, path, bytes, contentType) =>
        ok(
          admin.storage
            .from(bucket)
            .upload(path, bytes, { contentType, upsert: false }),
        )
      if (close) {
        const { m, history, rows, opinions } = await snapshot(
          call,
          start,
          date,
          day,
        )
        const complete = coverage(events, day, rows)
        const existing = await ok(
          admin.storage.from('informes').list('', { search: date + '.pdf' }),
        )
        if (existing.some((x) => x.name === date + '.pdf')) {
          if (
            complete.some((r) => !['terminada', 'omitida'].includes(r.status))
          )
            throw Error('Informe con pendientes')
          return
        }
        const gemini = await require('./gemini.cjs').audit({
          env,
          m,
          rows: complete,
          opinions,
          call,
          reserve: async () => {
            await store(
              'evidencias',
              'gemini/' + date + '.json',
              Buffer.from(JSON.stringify({ date, sha })),
              'application/json',
            )
            return true
          },
        })
        const file = pdf(m, history, opinions, complete, day, gemini)
        const put = async (bucket, path, bytes, mime) => {
          const list = await ok(
            admin.storage.from(bucket).list('', { search: path }),
          )
          if (!list.some((x) => x.name === path))
            await store(bucket, path, bytes, mime)
        }
        await put(
          'evidencias',
          date + '.json',
          Buffer.from(
            JSON.stringify({ m, rows: complete, day, seed, sha, gemini }),
          ),
          'application/json',
        )
        await put('informes', date + '.pdf', file, 'application/pdf')
        if (complete.some((r) => !['terminada', 'omitida'].includes(r.status)))
          throw Error('Informe con pendientes')
        return
      }
      const run =
        date +
        '-' +
        slot +
        '-' +
        env.GITHUB_RUN_ID +
        '-' +
        env.GITHUB_RUN_ATTEMPT
      const state = (status) =>
        call('sim_run', {
          p_run: run,
          p_status: status,
          p_day: day,
          p_seed: seed,
          p_commit: sha,
        })
      check((await call('sim_journal_day', { p_day: 0 })).length === 0)
      await state('en_curso')
      let failures = 0
      try {
        browser = await chromium.launch({
          executablePath: env.SIM_CHROME || '/usr/bin/google-chrome',
          args: ['--disable-quic'],
        })
        const read = reader(admin)
        failures = await batch(events, day, slot, async (e) => {
          const clock = local(new Date())
          check(clock.date === date && clock.minute < 1400)
          return once(
            call,
            e,
            run,
            (files) =>
              perform(admin, browser, e, async (tag, bytes) => {
                const path =
                  date +
                  '/' +
                  hash(e.key).slice(0, 16) +
                  '-' +
                  hash(run).slice(0, 12) +
                  '-' +
                  tag +
                  '.png'
                await store('evidencias', path, bytes, 'image/png')
                files.push(path)
              }),
            (x) => reconcile(x, read),
          )
        })
        if (failures) throw Error('acciones pendientes')
      } catch (err) {
        await state('fallida')
        throw err
      }
      await state('terminada')
    } finally {
      await browser?.close()
    }
  })
}
async function guarded(call, { seed, start, date, close }, work) {
  const controls = await call('sim_isolation_check', {})
  check(
    Array.isArray(controls) &&
      controls.length === 8 &&
      controls.every((x) => x?.ok === true && x.comprobacion) &&
      new Set(controls.map((x) => x.comprobacion)).size === 8,
  )
  const p_owner = randomUUID()
  check((await call('sim_lock', { p_owner, p_minutes: 60 })) === true)
  try {
    check(
      (await call('sim_runs_consistent', { p_seed: seed, p_start: start })) ===
        true,
    )
    check((await call('sim_day_closed', { p_jornada: date })) === close)
    return await work()
  } finally {
    await call('sim_unlock', { p_owner })
  }
}
async function snapshot(call, start, date, day) {
  const history = await call('sim_daily_stats', {
    p_desde: start,
    p_hasta: date,
  })
  const m = history.at(-1)?.datos
  check(history.at(-1)?.jornada === date && m?.jornada === date)
  const rows = await call('sim_journal_day', { p_day: day })
  const opinions = await call('sim_opinions', { p_jornada: date })
  return { m, history, rows, opinions }
}
// Ensayo del Día 0 (cohorte desechable, sin corrida mensual). Ver sim/ensayo.cjs.
async function ensayoMain(env, sha) {
  const { correr } = require('./ensayo.cjs')
  const admin = client(env.SIM_SERVICE_ROLE_KEY)
  const call = (n, p) => rpc(admin, n, p)
  const date = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Santiago',
  }).format(new Date())
  const r = await correr({
    date,
    sha: sha,
    call,
    once,
    store: (bucket, path, bytes, contentType) =>
      ok(
        admin.storage
          .from(bucket)
          .upload(path, bytes, { contentType, upsert: true }),
      ),
    launch: () =>
      chromium.launch({
        executablePath: env.SIM_CHROME || '/usr/bin/google-chrome',
        args: ['--disable-quic'],
      }),
    act: (browser, e, save) => perform(admin, browser, e, save),
  })
  // Solo conteos: el registro de Actions de un repositorio público es visible para cualquiera.
  console.log(
    'Ensayo del Día 0: ' +
      r.acciones +
      ' acciones registradas, ' +
      r.fallidas +
      ' con fallo.',
  )
  if (r.fallidas) throw Error('acciones pendientes')
}
// Prueba única del cierre de una vacante publicada (empresa desechable, se borra en la misma corrida). Ver sim/prueba-cierre.cjs.
async function pruebaCierreMain(env, sha) {
  const { correr, servicio } = require('./prueba-cierre.cjs')
  const admin = client(env.SIM_SERVICE_ROLE_KEY)
  const call = (n, p) => rpc(admin, n, p)
  const r = await correr({
    sha,
    call,
    db: servicio(admin, ok),
    store: (bucket, path, bytes, contentType) =>
      ok(
        admin.storage
          .from(bucket)
          .upload(path, bytes, { contentType, upsert: true }),
      ),
    launch: () =>
      chromium.launch({
        executablePath: env.SIM_CHROME || '/usr/bin/google-chrome',
        args: ['--disable-quic'],
      }),
    perform: (browser, e, save) => perform(admin, browser, e, save),
  })
  // Solo el resultado: el registro de Actions de un repositorio público es visible para cualquiera.
  console.log(
    'Prueba de cierre: ' +
      r.resultado +
      ' · limpieza ' +
      r.limpieza +
      ' · cifras ' +
      (r.cifras_restauradas ? 'restauradas' : 'distintas'),
  )
  if (r.resultado !== 'terminada') throw Error('prueba fallida')
}
if (require.main === module)
  main(process.env).catch(() => {
    console.error(
      'Corrida detenida. Revisar configuración, controles y registro privado.',
    )
    process.exitCode = 1
  })
module.exports = { once, config, guarded, snapshot }
