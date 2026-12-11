import { useEffect, useState } from 'react'
import { supabase } from './supabase'

// Modo efectivo del correo (prueba, demo o real). Mientras no sea «real», los correos a postulantes NO les llegan:
// las pantallas no deben prometerlos. Ante cualquier duda (sin respuesta) se asume que no llegan.
let cache = null
export function useEmailChannel() {
  const [mode, setMode] = useState(cache)
  useEffect(() => {
    if (cache) return
    supabase.rpc('email_channel').then(({ data }) => { cache = data || 'demo'; setMode(cache) }, () => setMode('demo'))
  }, [])
  return { mode, real: mode === 'real' }
}
