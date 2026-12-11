// Cómo se despacha cada correo de VINKA. Tres modos explícitos (clave «email_mode» en private.config):
//  - prueba: no se envía nada; el correo queda registrado como «simulado» (entornos de prueba y desarrollo).
//  - demo:   se envía SOLO al buzón de prueba («email_redirect_to»), con el destinatario original en el asunto.
//  - real:   se envía al destinatario original (requiere el proveedor configurado y un dominio verificado).
// Sin «email_mode», manda la clave de redirección: si existe es demo; si no, real (lo que describía la migración 20261209020000).
// Este módulo no usa APIs de Deno para poder probarlo con Vitest.

export type Mode = 'prueba' | 'demo' | 'real'
export type Plan =
  | { send: false; status: 'simulado' | 'sin_configurar' | 'sin_destinatario' | 'cuenta_de_prueba'; detail: string }
  | { send: true; status: 'demo' | 'enviado'; to: string; subject: string; demoFor: string | null; detail: string }

export function emailMode(cfg: Record<string, unknown> | null | undefined): Mode {
  const m = String(cfg?.email_mode ?? '').trim()
  if (m === 'prueba' || m === 'demo' || m === 'real') return m
  return String(cfg?.email_redirect_to ?? '').trim() ? 'demo' : 'real'
}

export function planDelivery(cfg: Record<string, unknown> | null | undefined, hasKey: boolean, to: string, subject: string): Plan {
  const mode = emailMode(cfg)
  const dest = String(to || '').trim()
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
