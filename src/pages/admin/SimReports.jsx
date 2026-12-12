import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { Screen, TopBar, Spinner } from '../../components/ui'
import { LoadError } from '../../components/LoadError'

// Informes diarios del simulador (solo existe en el entorno de simulación). Los PDF están en el almacenamiento privado
// «informes»; cada enlace es temporal (1 hora) y solo lo puede generar administración de VINKA.
export default function SimReports() {
  const [files, setFiles] = useState(null)
  const [err, setErr] = useState(false)
  const load = useCallback(async () => {
    setErr(false)
    const { data, error } = await supabase.storage.from('informes').list('', { limit: 200, sortBy: { column: 'name', order: 'desc' } })
    if (error) return setErr(true)
    setFiles((data || []).filter((f) => f.name.endsWith('.pdf')))
  }, [])
  useEffect(() => { load() }, [load])
  const open = async (name) => {
    const { data, error } = await supabase.storage.from('informes').createSignedUrl(name, 3600)
    if (error || !data?.signedUrl) return setErr(true)
    window.open(data.signedUrl, '_blank', 'noopener')
  }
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
                <button type="button" onClick={() => open(f.name)} className="flex w-full items-center justify-between rounded-xl bg-white p-4 text-left shadow-sm">
                  <span className="font-semibold">{f.name.replace(/\.pdf$/, '')}</span>
                  <span className="text-sm text-rosa-texto">Abrir PDF</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Screen>
  )
}
