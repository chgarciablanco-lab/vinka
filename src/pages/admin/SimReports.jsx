import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { Screen, TopBar, Spinner } from '../../components/ui'
import { LoadError } from '../../components/LoadError'

// Informes diarios del simulador (solo existe en el entorno de simulación). Los PDF están en el almacenamiento privado
// «informes»; cada enlace es temporal (1 hora) y solo lo puede generar administración de VINKA.
// Los enlaces se firman al cargar la lista y se muestran como enlaces normales: Safari en iPhone bloquea las pestañas
// que se abren después de esperar una respuesta, así que firmar al tocar no abría nada.
const VIGENCIA = 3600
const RENOVAR_MS = 50 * 60 * 1000

export default function SimReports() {
  const [files, setFiles] = useState(null)
  const [err, setErr] = useState(false)
  const firmado = useRef(0)
  const load = useCallback(async () => {
    setErr(false)
    const { data, error } = await supabase.storage.from('informes').list('', { limit: 200, sortBy: { column: 'name', order: 'desc' } })
    if (error) return setErr(true)
    const pdfs = (data || []).filter((f) => f.name.endsWith('.pdf'))
    if (!pdfs.length) return setFiles([])
    const { data: urls, error: e2 } = await supabase.storage.from('informes').createSignedUrls(pdfs.map((f) => f.name), VIGENCIA)
    if (e2) return setErr(true)
    const url = Object.fromEntries((urls || []).filter((u) => u.signedUrl && !u.error).map((u) => [u.path, u.signedUrl]))
    firmado.current = Date.now()
    setFiles(pdfs.map((f) => ({ name: f.name, url: url[f.name] || null })))
  }, [])
  useEffect(() => { load() }, [load])
  // Si la pantalla quedó abierta más de 50 minutos, los enlaces se renuevan al volver a ella
  useEffect(() => {
    const vuelve = () => { if (document.visibilityState === 'visible' && firmado.current && Date.now() - firmado.current > RENOVAR_MS) load() }
    document.addEventListener('visibilitychange', vuelve)
    return () => document.removeEventListener('visibilitychange', vuelve)
  }, [load])
  return (
    <Screen>
      <TopBar title="Informes del simulador" back="/" />
      <div className="px-6 pb-10" data-testid="sim-reports">
        <p className="mb-4 text-sm text-tinta-suave">Informe ejecutivo de cada jornada de la simulación (datos ficticios). El enlace de descarga dura una hora.</p>
        {err && <LoadError compact={!!files} stale={!!files} what="los informes" onRetry={load} />}
        {files == null ? (!err && <Spinner />) : files.length === 0 ? (
          <p className="rounded-xl bg-white p-4 text-sm text-tinta-suave">Todavía no hay informes.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {files.map((f) => (
              <li key={f.name}>
                {f.url ? (
                  <a href={f.url} target="_blank" rel="noopener noreferrer" className="flex w-full items-center justify-between rounded-xl bg-white p-4 text-left shadow-sm" data-testid="sim-report-link">
                    <span className="font-semibold">{f.name.replace(/\.pdf$/, '')}</span>
                    <span className="text-sm text-rosa-texto">Abrir PDF</span>
                  </a>
                ) : (
                  <div className="flex w-full items-center justify-between rounded-xl bg-white p-4 shadow-sm">
                    <span className="font-semibold">{f.name.replace(/\.pdf$/, '')}</span>
                    <button type="button" onClick={load} className="text-sm text-rosa-texto">Reintentar</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Screen>
  )
}
