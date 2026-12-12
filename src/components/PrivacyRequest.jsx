import { useRef, useState } from 'react'
import { errMsg } from '../lib/supabase'
import { ErrorBox } from './ui'

// Solicitudes sobre datos personales (Ley 21.719, arts. 4 a 11). Las usa «Mi cuenta» y la página «Tu proceso» (sin cuenta).
export const PRIVACY_KINDS = [
  ['acceso', 'Ver qué datos tienen sobre mí'],
  ['rectificacion', 'Corregir un dato'],
  ['supresion', 'Borrar un dato o un proceso'],
  ['oposicion', 'Oponerme a un uso de mis datos'],
  ['revision_humana', 'Revisión humana de un puntaje de IA o un filtro'],
  ['bloqueo', 'Suspender el uso mientras revisan mi solicitud'],
  ['portabilidad', 'Recibir mis datos para llevarlos a otro servicio'],
  ['retiro_consentimiento', 'Retirar una autorización'],
  ['otro', 'Otra consulta sobre mis datos'],
]
export const PRIVACY_STATUS = { recibida: 'Recibida', en_curso: 'En revisión', resuelta: 'Respondida', rechazada: 'No procede' }
export const fday = (d) => new Date(d).toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' })

/** Formulario de solicitud: lo usan la cuenta y la página «Tu proceso» (sin cuenta) */
export function PrivacyRequestForm({ onSend, onDone }) {
  const [kind, setKind] = useState('acceso')
  const [detail, setDetail] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(null)
  // Clave única de esta solicitud: si la conexión se corta y se reintenta, la base devuelve la misma (no se duplica)
  const key = useRef(typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`.replace(/[^0-9a-f]/g, '').padEnd(32, '0').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*/, '$1-$2-4$3-a$4-$5'))
  const send = async () => {
    setErr('')
    if (kind !== 'acceso' && kind !== 'portabilidad' && detail.trim().length < 5) return setErr('Cuéntanos brevemente qué necesitas (qué dato, qué proceso o qué uso).')
    setBusy(true)
    try { const r = await onSend(kind, detail.trim(), key.current); setSent(r); onDone?.({ ...r, kind }) } catch (e) { setErr(e.message || errMsg(e)) }
    setBusy(false)
  }
  if (sent) return (
    <p role="status" className="rounded-xl bg-[#EAF6EF] px-3 py-2.5 text-sm leading-relaxed text-[#134A2B]">
      <b>Recibimos tu solicitud.</b> Te responderemos a más tardar el {fday(sent.due_at)}{kind === 'bloqueo' ? ' (2 días hábiles)' : ''}.
    </p>
  )
  return (
    <div className="flex flex-col gap-2.5">
      <label className="flex flex-col gap-1"><span className="text-xs font-semibold text-tinta-3">¿Qué necesitas?</span>
        <select className="input h-11" value={kind} onChange={(e) => setKind(e.target.value)}>{PRIVACY_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label className="flex flex-col gap-1"><span className="text-xs font-semibold text-tinta-3">Detalle</span>
        <textarea className="textarea h-24 resize-none" maxLength={2000} value={detail} onChange={(e) => setDetail(e.target.value)}
          placeholder={kind === 'revision_humana' ? 'Ej.: el puntaje de IA en la vacante Cajero/a no considera mi experiencia en caja.' : 'Ej.: qué dato, en qué proceso o vacante.'} /></label>
      <span className="text-xs leading-snug text-tinta-3">Es gratis. Respondemos dentro de 30 días corridos; si pides suspender el uso de tus datos, en 2 días hábiles.</span>
      <ErrorBox>{err}</ErrorBox>
      <button className="btn h-11" disabled={busy} onClick={send}>{busy ? 'Enviando…' : 'Enviar solicitud'}</button>
    </div>
  )
}


/** Historial de solicitudes con su estado y respuesta */
export function PrivacyRequestList({ items }) {
  if (!items?.length) return null
  return (
    <ul className="flex flex-col divide-y divide-[#F1E7ED]" aria-label="Tus solicitudes" data-testid="privacy-list">
      {items.map((r) => (
        <li key={r.id} className="flex flex-col gap-0.5 py-2.5 text-[13px]">
          <span className="flex justify-between gap-2"><b>{(PRIVACY_KINDS.find(([k]) => k === r.kind) || [null, r.kind])[1]}</b><span className="shrink-0 text-tinta-3">{PRIVACY_STATUS[r.status] || r.status}</span></span>
          <span className="text-tinta-3">{r.resolved_at ? `Respondida el ${fday(r.resolved_at)}` : `Plazo: ${fday(r.due_at)}`}</span>
          {r.response && <span className="whitespace-pre-line text-tinta-2">{r.response}</span>}
        </li>
      ))}
    </ul>
  )
}
