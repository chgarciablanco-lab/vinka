// Prueba única del cierre de una vacante publicada (sim/prueba-cierre.cjs), sin red: servicios simulados.
const test = require('node:test'),
  assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { authorize, correr, RAMA, CIFRAS } = require('../../sim/prueba-cierre.cjs')
const sha = 'a'.repeat(40)
const env = {
  GITHUB_EVENT_NAME: 'workflow_dispatch',
  GITHUB_REF: RAMA,
  GITHUB_SHA: sha,
  SIM_PRUEBA_COMMIT: sha,
  SIM_PRUEBA_CIERRE: 'AUTORIZADO',
  SIM_PROGRAMADO: '',
}

test('la prueba de cierre tiene su propia autorización, rama y versión', () => {
  assert.equal(authorize(env, sha), sha)
  for (const patch of [
    { SIM_PRUEBA_CIERRE: '' },
    { SIM_PRUEBA_COMMIT: 'b'.repeat(40) },
    { SIM_PRUEBA_COMMIT: sha.slice(0, 7) },
    { GITHUB_SHA: 'b'.repeat(40) },
    { GITHUB_REF: 'refs/heads/sim/motor-ats' },
    { GITHUB_REF: 'refs/heads/main' },
    { GITHUB_EVENT_NAME: 'schedule' },
    { GITHUB_EVENT_NAME: 'push' },
    { SIM_PROGRAMADO: '1' },
  ])
    assert.throws(() => authorize({ ...env, ...patch }, sha))
  // La autorización del mes o del ensayo no sirve para esta prueba
  assert.throws(() =>
    authorize({ ...env, SIM_PRUEBA_CIERRE: '', SIM_MONTH_ENABLED: 'AUTORIZADO', SIM_ENABLED: 'AUTORIZADO' }, sha),
  )
})

// Simulador falso: una vacante que pasa por borrador → publicada → cerrada y cifras que siguen a la base
function falso({ falla, sobra = 0, sinLimpiar = false, cerrada = true, minuto = '15:00' } = {}) {
  const base = Object.fromEntries(CIFRAS.map((k) => [k, 10]))
  const s = { empresa: false, job: null, sobra, llamadas: [], subidas: [], limpiezas: 0, lock: 0 }
  const cifras = () => ({
    jornada: '2027-01-05',
    ...base,
    empresas: base.empresas + (s.empresa ? 1 : 0),
    procesos: base.procesos + (s.job ? 1 : 0),
    procesos_cerrados: base.procesos_cerrados + (s.job?.status === 'closed' ? 1 : 0),
  })
  const deps = {
    sha,
    now: () => new Date('2027-01-05T' + minuto + ':00-03:00'),
    call: async (n, p) => {
      s.llamadas.push(n)
      if (n === 'sim_isolation_check')
        return Array.from({ length: 8 }, (_, i) => ({ ok: true, comprobacion: 'c' + i }))
      if (n === 'sim_lock') return ++s.lock === 1
      if (n === 'sim_unlock') return s.lock--
      if (n === 'sim_day_closed') return false
      if (n === 'sim_metrics') return cifras()
      throw Error('rpc ' + n)
    },
    db: {
      findJob: async () => s.job && { ...s.job },
      leftovers: async () => s.sobra + (s.empresa ? 1 : 0) + (s.job ? 1 : 0),
      cleanup: async () => {
        s.limpiezas++
        if (sinLimpiar) return
        s.empresa = false
        s.job = null
        s.sobra = 0
      },
    },
    store: async (bucket, path) => s.subidas.push(bucket + '/' + path),
    launch: async () => ({ close: async () => {} }),
    perform: async (_b, e, save) => {
      assert.equal(e.actor.name, 'SIM PRUEBA CIERRE c951')
      if (falla === e.type) throw Error('cierre')
      if (e.type === 'alta') s.empresa = true
      if (e.type === 'publicar') s.job = { status: 'published', closed_at: null }
      if (e.type === 'cerrar' && cerrada) s.job = { status: 'closed', closed_at: '2027-01-05T18:00:00Z' }
      await save('resultado', Buffer.from('png'))
    },
  }
  return { s, deps }
}

test('publica, cierra, cuenta el cierre y deja las cifras como estaban', async () => {
  const { s, deps } = falso()
  const r = await correr(deps)
  assert.equal(r.resultado, 'terminada')
  assert.equal(r.contador, 1)
  assert.equal(r.limpieza, 'completa')
  assert.equal(r.cifras_restauradas, true)
  assert.deepEqual(r.pasos, { alta: 'terminada', publicar: 'terminada', cerrar: 'terminada' })
  assert.equal(s.limpiezas, 1)
  assert.equal(s.lock, 0)
  assert.ok(s.subidas.includes('evidencias/prueba-cierre/2027-01-05.json'))
  assert.ok(s.subidas.every((x) => x.startsWith('evidencias/prueba-cierre/')))
  // Nada del registro del mes
  assert.ok(!s.llamadas.some((n) => /journal|sim_run/.test(n)))
})

test('si el cierre falla, igual borra todo, suelta el motor y lo informa', async () => {
  const { s, deps } = falso({ falla: 'cerrar' })
  const r = await correr(deps)
  assert.equal(r.resultado, 'fallida: cierre')
  assert.equal(r.limpieza, 'completa')
  assert.equal(r.cifras_restauradas, true)
  assert.equal(s.limpiezas, 1)
  assert.equal(s.lock, 0)
})

test('un cierre que no cambia el estado no pasa', async () => {
  const { deps } = falso({ cerrada: false })
  const r = await correr(deps)
  assert.equal(r.resultado, 'fallida: cierre')
})

test('si la limpieza no deja las cifras como estaban, la prueba falla', async () => {
  const { deps } = falso({ sinLimpiar: true })
  const r = await correr(deps)
  assert.equal(r.limpieza, 'incompleta')
  assert.equal(r.cifras_restauradas, false)
  assert.equal(r.resultado, 'fallida: limpieza')
})

test('no corre fuera de horario ni con restos de otra prueba', async () => {
  for (const minuto of ['08:59', '22:00', '23:40']) {
    const { s, deps } = falso({ minuto })
    await assert.rejects(correr(deps))
    assert.ok(!s.llamadas.includes('sim_lock'))
  }
  const { s, deps } = falso({ sobra: 1 })
  await assert.rejects(correr(deps), /prueba anterior/)
  assert.equal(s.lock, 0)
  assert.equal(s.limpiezas, 0)
})

test('el paso de Bash del flujo solo deja pasar la prueba desde su rama y con su SHA', () => {
  const fs = require('node:fs'),
    { execFileSync, spawnSync } = require('node:child_process')
  const dir = fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'vinka-cierre-'))
  try {
    const y = readFileSync(__dirname + '/../../.github/workflows/sim.yml', 'utf8')
    const code = y.split('        run: |\n')[1].split('\n      - ')[0].replace(/^          /gm, '')
    assert.ok(code.includes('prueba-cierre'))
    const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim()
    git('init', '-q')
    fs.mkdirSync(dir + '/sim')
    fs.writeFileSync(dir + '/sim/prueba-cierre.cjs', 'test')
    git('add', '.')
    git('-c', 'user.name=Test', '-c', 'user.email=sim@example.com', 'commit', '-qm', 'prueba')
    const head = git('rev-parse', 'HEAD')
    const base = {
      FASE: 'prueba-cierre',
      PROGRAMADO: '',
      GITHUB_EVENT_NAME: 'workflow_dispatch',
      GITHUB_REF: RAMA,
      GITHUB_SHA: head,
      SIM_PRUEBA_COMMIT: head,
      SIM_PRUEBA_CIERRE: 'AUTORIZADO',
      // Sin las variables del mes: la prueba no depende de ellas
      SIM_COMMIT: '',
      SIM_MONTH_ENABLED: '',
      SIM_ENABLED: '',
    }
    for (const [ok, patch] of [
      [true, {}],
      [false, { SIM_PRUEBA_CIERRE: '' }],
      [false, { SIM_PRUEBA_COMMIT: 'b'.repeat(40) }],
      [false, { GITHUB_SHA: 'b'.repeat(40) }],
      [false, { GITHUB_REF: 'refs/heads/sim/motor-ats' }],
      [false, { PROGRAMADO: '1' }],
      [false, { GITHUB_EVENT_NAME: 'schedule' }],
      // Otra fase sigue exigiendo SIM_COMMIT como antes
      [false, { FASE: 'ensayo' }],
    ]) {
      const p = spawnSync('bash', ['-c', code], {
        cwd: dir,
        env: { ...process.env, ...base, ...patch },
        encoding: 'utf8',
      })
      assert.equal(p.status === 0, ok, JSON.stringify(patch) + p.stderr)
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
