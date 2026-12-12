import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, errMsg } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { LEGAL_CHANGES, LEGAL_VERSION } from '../lib/legal'

// Aviso a las cuentas creadas con una versión anterior de los términos y la política: se acepta la vigente y queda
// registrado (Ley 21.719: el responsable debe poder probar el consentimiento). No bloquea el uso: se puede dejar para después.
const LATER = 'vinka-legal-later'

export function LegalUpdate() {
  const { profile, refresh } = useAuth()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [later, setLater] = useState(() => { try { return sessionStorage.getItem(LATER) === LEGAL_VERSION } catch { return false } })
  // Sin la columna (base aún sin la migración) no se pide nada: no habría dónde registrar la aceptación
  if (!profile || !('terms_version' in profile) || profile.terms_version === LEGAL_VERSION || later) return null
  const accept = async () => {
    setErr(''); setBusy(true)
    const { error } = await supabase.rpc('accept_legal', { p_version: LEGAL_VERSION })
    setBusy(false)
    if (error) return setErr(errMsg(error))
    refresh?.()
  }
  const postpone = () => { try { sessionStorage.setItem(LATER, LEGAL_VERSION) } catch { /* sin almacenamiento */ } setLater(true) }
  return (
    <div role="region" aria-label="Actualización de términos y privacidad" data-testid="legal-update"
      className="fixed inset-x-3 bottom-24 z-40 mx-auto flex max-w-md flex-col gap-2.5 rounded-2xl border border-rosa-borde bg-white p-4 shadow-[0_8px_30px_rgba(23,19,26,0.18)] lg:bottom-6 lg:left-auto lg:right-6 lg:mx-0">
      <span className="text-[15px] font-bold">Actualizamos los términos y la política de privacidad</span>
      <span className="text-[13px] leading-snug text-tinta-2">Versión {LEGAL_VERSION}. Para seguir cumpliendo la ley de protección de datos te pedimos revisarla y aceptarla.</span>
      {open && (
        <ul className="flex list-disc flex-col gap-1 pl-5 text-[13px] leading-snug text-tinta-2">
          {LEGAL_CHANGES.map((c) => <li key={c}>{c}</li>)}
          <li><Link to="/legal/privacidad" className="font-semibold text-rosa-texto underline">Política de privacidad</Link> · <Link to="/legal/terminos" className="font-semibold text-rosa-texto underline">Términos</Link></li>
        </ul>
      )}
      {err && <span className="text-[13px] text-[#B42318]">{err}</span>}
      <div className="grid grid-cols-3 gap-2">
        <button className="btn-sm h-11 border border-linea bg-white text-[13px]" onClick={postpone}>Más tarde</button>
        <button className="btn-sm h-11 border border-linea bg-white text-[13px]" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Ocultar' : 'Ver cambios'}</button>
        <button className="btn h-11 text-[13px]" disabled={busy} onClick={accept}>{busy ? 'Guardando…' : 'Acepto'}</button>
      </div>
    </div>
  )
}
