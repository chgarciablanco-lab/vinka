// Auditoría 10-12, hallazgo 2: modos de envío de correo (prueba, demo, real) y reintentos sin duplicar
import { describe, it, expect } from 'vitest'
import { emailMode, planDelivery, resultOf, legacyStatus, canDispatch, sampleAllowed, dispatchOutbox, outboxKey } from '../../supabase/functions/notify-match/delivery.ts'

const DEMO = { email_mode: 'demo', email_redirect_to: 'buzon@prueba.test' }
describe('modo de envío', () => {
  it('sin email_mode o con uno mal escrito: no se envía nada (antes caía en envío real)', () => {
    expect(emailMode({ email_redirect_to: 'x@y.z' })).toBe('invalido')
    expect(emailMode({})).toBe('invalido')
    expect(emailMode({ email_mode: 'Real ' })).toBe('invalido')
    expect(emailMode({ email_mode: 'prueba', email_redirect_to: 'x@y.z' })).toBe('prueba')
    expect(planDelivery({}, true, 'ana@correo.cl', 'x')).toMatchObject({ send: false, status: 'sin_configurar' })
    expect(planDelivery({ email_mode: 'reall' }, true, 'ana@correo.cl', 'x')).toMatchObject({ send: false, status: 'sin_configurar' })
  })
  it('prueba: no se envía nada y queda «simulado»', () => {
    const p = planDelivery({ email_mode: 'prueba', email_redirect_to: 'buzon@prueba.test' }, true, 'ana@correo.cl', 'Entrevista')
    expect(p).toMatchObject({ send: false, status: 'simulado' })
  })
  it('demo: va SOLO al buzón de prueba, con el destinatario original en el asunto', () => {
    const p = planDelivery(DEMO, true, 'ana@correo.cl', 'Nova te propone una entrevista')
    expect(p).toMatchObject({ send: true, status: 'demo', to: 'buzon@prueba.test', subject: '[Demo → ana@correo.cl] Nova te propone una entrevista', demoFor: 'ana@correo.cl' })
  })
  it('demo sin buzón de prueba: error de configuración (no se envía a la persona)', () => {
    expect(planDelivery({ email_mode: 'demo' }, true, 'ana@correo.cl', 'x')).toMatchObject({ send: false, status: 'sin_configurar' })
  })
  it('real (explícito): va al destinatario original', () => {
    expect(planDelivery({ email_mode: 'real' }, true, 'ana@correo.cl', 'Carta oferta')).toMatchObject({ send: true, status: 'enviado', to: 'ana@correo.cl', subject: 'Carta oferta', demoFor: null })
  })
  it('real sin clave del proveedor, sin destinatario o con cuenta de prueba: no se envía y se explica', () => {
    expect(planDelivery({ email_mode: 'real' }, false, 'ana@correo.cl', 'x').status).toBe('sin_configurar')
    expect(planDelivery({ email_mode: 'real' }, true, '', 'x').status).toBe('sin_destinatario')
    expect(planDelivery({ email_mode: 'real' }, true, 'ana@example.com', 'x').status).toBe('cuenta_de_prueba')
  })
  it('error del proveedor: «error_proveedor» con su código; las columnas antiguas conservan «error_403»', () => {
    const r = resultOf(planDelivery({ email_mode: 'real' }, true, 'ana@correo.cl', 'x'), false, 403)
    expect(r).toMatchObject({ status: 'error_proveedor', code: 403 })
    expect(legacyStatus(r)).toBe('error_403')
    expect(resultOf(planDelivery(DEMO, true, 'a@b.cl', 'x'), true, 200).status).toBe('demo')
  })
  it('reintentar: solo se vuelve a despachar lo que nunca se procesó o falló', () => {
    expect(canDispatch(null)).toBe(true)
    expect(canDispatch('error_proveedor')).toBe(true)
    expect(canDispatch('sin_configurar')).toBe(true)
    for (const st of ['demo', 'enviado', 'simulado', 'enviando']) expect(canDispatch(st)).toBe(false)
  })

  it('muestras: solo al buzón de prueba o a la lista autorizada', () => {
    expect(sampleAllowed(DEMO, 'buzon@prueba.test')).toBe(true)
    expect(sampleAllowed({ ...DEMO, email_sample_to: 'a@b.cl, c@d.cl' }, 'C@D.cl')).toBe(true)
    expect(sampleAllowed(DEMO, 'cualquiera@gmail.com')).toBe(false)
    expect(sampleAllowed({}, '')).toBe(false)
  })
})

describe('despacho único de un correo del ATS', () => {
  const mail = { id: 'm1', to_email: 'ana@correo.cl', subject: 'Entrevista' }
  const mk = (over = {}) => {
    const sent = []; const saves = []; let claimed = false
    const deps = {
      claim: async () => (claimed ? null : ((claimed = true), mail)),
      build: async () => ({ html: '<body>x</body>', text: 'x' }),
      send: async (plan, h, t, key) => { sent.push({ to: plan.to, key }); return { ok: true, code: 200 } },
      save: async (id, row) => { saves.push(row); return true },
      ...over,
    }
    return { deps, sent, saves, reclaim: () => { claimed = false } }
  }
  it('demo: envía una vez al buzón y registra «demo»', async () => {
    const t = mk()
    const r = await dispatchOutbox('m1', DEMO, true, t.deps)
    expect(r).toMatchObject({ status: 'demo', saved: true })
    expect(t.sent).toEqual([{ to: 'buzon@prueba.test', key: outboxKey('m1') }])
    expect(await dispatchOutbox('m1', DEMO, true, t.deps)).toMatchObject({ status: 'ya_despachado' })
    expect(t.sent.length).toBe(1)
  })
  it('el proveedor acepta pero falla el registro: se informa y el reintento usa la MISMA clave (el proveedor no lo entrega dos veces)', async () => {
    const t = mk({ save: async () => false })
    const r = await dispatchOutbox('m1', DEMO, true, t.deps)
    expect(r).toMatchObject({ status: 'registro_fallido', saved: false })
    t.reclaim() // pasado el plazo, la base permite retomarlo
    await dispatchOutbox('m1', DEMO, true, t.deps)
    expect(t.sent.map((x) => x.key)).toEqual([outboxKey('m1'), outboxKey('m1')])
  })
  it('el registro falla una vez y el segundo intento lo guarda', async () => {
    let n = 0
    const t = mk({ save: async () => ++n > 1 })
    expect(await dispatchOutbox('m1', DEMO, true, t.deps)).toMatchObject({ status: 'demo', saved: true })
  })
  it('modo inválido: no se envía y queda «sin_configurar»', async () => {
    const t = mk()
    const r = await dispatchOutbox('m1', { email_mode: 'x' }, true, t.deps)
    expect(r.status).toBe('sin_configurar'); expect(t.sent.length).toBe(0); expect(t.saves[0].delivery_status).toBe('sin_configurar')
  })
})
