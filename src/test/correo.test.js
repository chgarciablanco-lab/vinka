// Auditoría 10-12, hallazgo 2: modos de envío de correo (prueba, demo, real) y reintentos sin duplicar
import { describe, it, expect } from 'vitest'
import { emailMode, planDelivery, resultOf, legacyStatus, canDispatch } from '../../supabase/functions/notify-match/delivery.ts'

const DEMO = { email_mode: 'demo', email_redirect_to: 'buzon@prueba.test' }
describe('modo de envío', () => {
  it('sin email_mode: la clave de redirección decide (demo si existe, real si no)', () => {
    expect(emailMode({ email_redirect_to: 'x@y.z' })).toBe('demo')
    expect(emailMode({})).toBe('real')
    expect(emailMode({ email_mode: 'prueba', email_redirect_to: 'x@y.z' })).toBe('prueba')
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
  it('real: va al destinatario original (esto antes quedaba «simulado» al quitar la redirección)', () => {
    expect(planDelivery({}, true, 'ana@correo.cl', 'Carta oferta')).toMatchObject({ send: true, status: 'enviado', to: 'ana@correo.cl', subject: 'Carta oferta', demoFor: null })
  })
  it('real sin clave del proveedor, sin destinatario o con cuenta de prueba: no se envía y se explica', () => {
    expect(planDelivery({ email_mode: 'real' }, false, 'ana@correo.cl', 'x').status).toBe('sin_configurar')
    expect(planDelivery({ email_mode: 'real' }, true, '', 'x').status).toBe('sin_destinatario')
    expect(planDelivery({ email_mode: 'real' }, true, 'ana@example.com', 'x').status).toBe('cuenta_de_prueba')
  })
  it('error del proveedor: «error_proveedor» con su código; las columnas antiguas conservan «error_403»', () => {
    const r = resultOf(planDelivery({}, true, 'ana@correo.cl', 'x'), false, 403)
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
})
