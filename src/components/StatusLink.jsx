import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'

// Desde la página de una entrevista o carta sin cuenta: enlace a «Tu proceso» (solo si el enlace actual es válido)
export function StatusLink({ kind, token, className = '' }) {
  const [path, setPath] = useState('')
  useEffect(() => { supabase.rpc('public_ext_status_path', { p_kind: kind, p_token: token }).then(({ data }) => setPath(data || '')) }, [kind, token])
  if (!path) return null
  return <Link to={path} className={`flex items-center justify-center gap-1 py-2 text-sm font-semibold text-rosa-texto ${className}`}>Ver todo mi proceso ›</Link>
}
