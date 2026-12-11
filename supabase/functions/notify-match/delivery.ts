// Cómo se despacha cada correo de VINKA. Tres modos explícitos (clave «email_mode» en private.config):
//  - prueba: no se envía nada; el correo queda registrado como «simulado» (entornos de prueba y desarrollo).
//  - demo:   se envía SOLO al buzón de prueba («email_redirect_to»), con el destinatario original en el asunto.
//  - real:   se envía al destinatario original (requiere el proveedor configurado y un dominio verificado).
// Sin «email_mode» válido no se envía nada: hay que elegir el modo a propósito.
// Este módulo no usa APIs de Deno para poder probarlo con Vitest.

export type Mode = 'prueba' | 'demo' | 'real'
export type Plan =
  | { send: false; status: 'simulado' | 'sin_configurar' | 'sin_destinatario' | 'cuenta_de_prueba'; detail: string }
  | { send: true; status: 'demo' | 'enviado'; to: string; subject: string; demoFor: string | null; detail: string }

// Sin modo explícito o con un modo mal escrito NO se envía nada (antes, sin buzón de prueba, caía en envío real)
export function emailMode(cfg: Record<string, unknown> | null | undefined): Mode | 'invalido' {
  const m = String(cfg?.email_mode ?? '').trim()
  if (m === 'prueba' || m === 'demo' || m === 'real') return m
  return 'invalido'
}

export function planDelivery(cfg: Record<string, unknown> | null | undefined, hasKey: boolean, to: string, subject: string): Plan {
  const mode = emailMode(cfg)
  const dest = String(to || '').trim()
  if (mode === 'invalido') return { send: false, status: 'sin_configurar', detail: 'Modo de correo ausente o no válido (email_mode debe ser prueba, demo o real)' }
  if (mode === 'prueba') return { send: false, status: 'simulado', detail: 'Entorno de prueba: no se envía ningún correo' }
  if (!hasKey) return { send: false, status: 'sin_configurar', detail: 'Falta la clave del proveedor de correo (RESEND_API_KEY)' }
  if (mode === 'demo') {
    const demo = String(cfg?.email_redirect_to ?? '').trim()
    if (!demo) return { send: false, status: 'sin_configurar', detail: 'Modo demostración sin buzón de prueba (email_redirect_to)' }
    const who = dest || 'sin correo registrado'
    return { send: true, status: 'demo', to: demo, subject: `[Demo → ${who}] ${subject}`, demoFor: who, detail: `Enviado al buzón de prueba; destinatario original: ${who}` }
  }
  if (!dest) return { send: false, status: 'sin_destinatario', detail: 'La persona no tiene correo registrado' }
  // Las cuentas de prueba nunca reciben correo real
  if (dest.toLowerCase().endsWith('@example.com')) return { send: false, status: 'cuenta_de_prueba', detail: 'Cuenta de prueba (@example.com): no se envía' }
  return { send: true, status: 'enviado', to: dest, subject, demoFor: null, detail: '' }
}

// Estado final según la respuesta del proveedor
export type Result = { status: string; detail: string; code?: number }
export function resultOf(plan: Plan, ok: boolean, code: number): Result {
  if (!plan.send) return { status: plan.status, detail: plan.detail }
  return ok ? { status: plan.status, detail: plan.detail, code } : { status: 'error_proveedor', detail: `El proveedor de correo respondió ${code}`, code }
}
// Para las columnas que ya existían (invitaciones, cotizaciones, avisos): el error conserva su código, p. ej. «error_403»
export const legacyStatus = (r: Result) => (r.status === 'error_proveedor' ? `error_${r.code}` : r.status)

// Un correo del ATS solo se despacha si nunca se procesó o si el intento anterior falló (reintentar no duplica envíos)
export const RETRYABLE = ['sin_configurar', 'error_proveedor']
export const canDispatch = (status: string | null | undefined) => status == null || RETRYABLE.includes(status)

// Muestras de plantillas: solo a destinos autorizados (el buzón de prueba o la lista «email_sample_to»)
export function sampleAllowed(cfg: Record<string, unknown> | null | undefined, to: string): boolean {
  const dest = String(to || '').trim().toLowerCase()
  if (!dest) return false
  const allowed = [cfg?.email_redirect_to, ...String(cfg?.email_sample_to ?? '').split(',')].map((x) => String(x ?? '').trim().toLowerCase()).filter(Boolean)
  return allowed.includes(dest)
}

// Despacho de un correo del ATS, una sola vez:
//  1) se «toma» en la base (si ya se envió, no se vuelve a tomar);
//  2) se envía con una clave de idempotencia estable por correo: si se reintenta (p. ej. el proveedor aceptó pero falló
//     el registro), el proveedor reconoce la clave y no lo entrega dos veces;
//  3) se registra el resultado y se comprueba que quedó guardado (un reintento; si no, se informa «registro_fallido»).
export type OutboxDeps = {
  claim: (id: string) => Promise<any>
  build: (m: any) => Promise<{ html: string; text: string }>
  send: (plan: Extract<Plan, { send: true }>, html: string, text: string, idempotencyKey: string) => Promise<{ ok: boolean; code: number }>
  save: (id: string, row: Record<string, unknown>) => Promise<boolean>
}
export const outboxKey = (id: string) => `vinka-outbox-${id}`
export async function dispatchOutbox(id: string, cfg: Record<string, unknown> | null | undefined, hasKey: boolean, deps: OutboxDeps) {
  const m = await deps.claim(id)
  if (!m?.id) return { status: 'ya_despachado', detail: '', saved: true }
  const plan = planDelivery(cfg, hasKey, m.to_email, m.subject)
  let r: Result
  if (!plan.send) r = resultOf(plan, false, 0)
  else {
    const { html, text } = await deps.build(m)
    const sent = await deps.send(plan, html, text, outboxKey(m.id))
    r = resultOf(plan, sent.ok, sent.code)
  }
  const row = { delivered_to: plan.send ? plan.to : null, delivery_status: r.status, delivery_detail: r.detail, delivered_at: new Date().toISOString() }
  let saved = await deps.save(m.id, row)
  if (!saved) saved = await deps.save(m.id, row)
  return { status: saved ? r.status : 'registro_fallido', detail: r.detail, saved }
}
