import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'

// Desde la página de una entrevista o carta sin cuenta: enlace a «Tu proceso» (solo si el enlace actual es válido),
// más el aviso de privacidad: quién es responsable de los datos y dónde pedir verlos, corregirlos o borrarlos.
export function StatusLink({ kind, token, className = '' }) {
  const [path, setPath] = useState('')
  useEffect(() => { supabase.rpc('public_ext_status_path', { p_kind: kind, p_token: token }).then(({ data, error }) => { if (!error) setPath(data || '') }) }, [kind, token])
  if (!path) return null
  return (
    <>
      <Link to={path} className={`flex items-center justify-center gap-1 py-2 text-sm font-semibold text-rosa-texto ${className}`}>Ver todo mi proceso ›</Link>
      <p className="text-center text-xs leading-relaxed text-tinta-3" data-testid="privacy-notice">
        La empresa es responsable de tus datos para este proceso y usa VINKA como plataforma. En «Ver todo mi proceso» puedes pedir verlos, corregirlos o borrarlos. <Link to="/legal/privacidad" className="underline">Privacidad</Link>
      </p>
    </>
  )
}
