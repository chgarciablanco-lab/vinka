const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs')
const { audit, parse } = require('../../sim/gemini.cjs')
const { week } = require('../../sim/pdf.cjs')
const msg = 'La portada móvil de 390 px identifica el servicio.'
function data(nota = 8) {
  return {
    usageMetadata: { totalTokenCount: 133 },
    candidates: [
      {
        finishReason: 'STOP',
        content: {
          parts: [
            {
              text: JSON.stringify({
                resumen: msg,
                recomendaciones: msg,
                prioridades: msg,
                notas: [
                  { criterio: 'experiencia_movil', nota, justificacion: msg },
                ],
              }),
            },
          ],
        },
      },
    ],
  }
}
function fixture(t) {
  const dir = fs.mkdtempSync(require('node:os').tmpdir() + '/gem-')
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  for (const w of [390, 1440]) {
    const b = Buffer.alloc(24)
    b.write('89504e470d0a1a0a', 0, 'hex')
    b.writeUInt32BE(w, 16)
    b.writeUInt32BE(w === 390 ? 844 : 900, 20)
    fs.writeFileSync(dir + '/portada-' + w + '.png', b)
  }
  return {
    env: {
      SIM_COVERS: dir,
      SIM_GEMINI_FREE: 'CONFIRMADO',
      GEMINI_API_KEY: 'fake-key',
    },
    m: { jornada: '2026-12-13', cv_dia: 5, nota: 'privado' },
    rows: [
      { action: 'alta', status: 'terminada', detail: { texto: 'privado' } },
    ],
    opinions: [{ assistant: 'claude', resumen: 'privado' }],
    reserve: async () => true,
    call: async () => 1,
    send: async () => ({ ok: true, json: async () => data() }),
  }
}
test('Solo agregados y dos imágenes, sin opiniones ajenas. Una vez por jornada', async (t) => {
  const f = fixture(t)
  let count = 0
  f.send = async (url, opts) => {
    count++
    assert.equal(opts.redirect, 'error')
    assert.doesNotMatch(opts.body, /privado|fake-key/)
    assert.match(opts.body, /cv_dia/)
    assert.equal(JSON.parse(opts.body).contents[0].parts.length, 3)
    return { ok: true, json: async () => data() }
  }
  f.call = async (name, p) => {
    assert.equal(name, 'sim_opinion_upsert')
    assert.equal(p.p_assistant, 'gemini')
    assert.equal(p.p_jornada, f.m.jornada)
    assert.match(p.p_consumo, /133/)
  }
  assert.equal(await audit(f), 'registrada')
  assert.equal(f.opinions.length, 2)
  await audit(f)
  assert.equal(count, 1)
})
test('Sin consentimiento, clave, imágenes o reserva no se envía', async (t) => {
  const f = fixture(t)
  let n = 0
  f.send = () => {
    n++
  }
  for (const k of Object.keys(f.env))
    await audit({ ...f, env: { ...f.env, [k]: '' } })
  await audit({ ...f, reserve: async () => false })
  await audit({
    ...f,
    reserve: async () => {
      throw Error()
    },
  })
  assert.equal(n, 0)
})
test('Cuota agotada sin reintentos, fallo de guardado sin atribución', async (t) => {
  const f = fixture(t)
  let n = 0
  assert.equal(
    await audit({
      ...f,
      send: async () => {
        n++
        return { ok: false, status: 429 }
      },
    }),
    'cuota agotada',
  )
  assert.equal(n, 1)
  assert.equal(
    await audit({
      ...f,
      call: async () => {
        throw Error()
      },
    }),
    'sin resultado validado',
  )
  assert.equal(f.opinions.length, 1)
})
test('Rechaza calificaciones inválidas y respuestas incompletas', () => {
  for (const x of [0, 11, '8', null]) assert.throws(() => parse(data(x)))
  assert.throws(() => parse({}))
})
test('La ventana no rellena faltantes ni cuenta días anteriores', () => {
  const s = week(
    ['01', '08', '10'].map((x) => ({
      jornada: '2026-12-' + x,
      datos: { cv_dia: 2 },
    })),
    10,
  )
  assert.match(s, /4 \(2\/7 días\)/)
  assert.match(s, /N\/E/)
})
test('El ensayo no muestra promedios de cero días', () => {
  assert.match(week([], 0), /Excluido/)
})
