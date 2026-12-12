import { supabase } from './supabase'

/** Reportes de test en PDF para el anexo del informe. Hay un máximo, que se informa antes; nada se omite en silencio:
 *  devuelve lo descargado, lo que falló y lo que quedó fuera por el límite. */
export const MAX_ANNEX = 6
export async function loadAnnex(files, dl = (path) => supabase.storage.from('evaluaciones').download(path)) {
  const items = [], failed = [], skipped = files.slice(MAX_ANNEX).map((f) => f.name || f.path.split('/').pop())
  for (const f of files.slice(0, MAX_ANNEX)) {
    const name = f.name || f.path.split('/').pop()
    try {
      const { data, error } = await dl(f.path)
      if (error || !data) failed.push(name); else items.push({ name, bytes: new Uint8Array(await data.arrayBuffer()) })
    } catch { failed.push(name) }
  }
  return { items, failed, skipped }
}

