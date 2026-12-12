import { useCallback, useEffect, useRef, useState } from 'react'

// Carga de datos que distingue «cargando», «error» y «datos válidos»: un error nunca se convierte en lista vacía ni en cero.
// - fetcher: () => promesa de { data, error } (consulta de supabase) o de un valor; si lanza, cuenta como error.
// - Ante un error temporal conserva el último dato válido (loaded sigue en true) y expone error para mostrar «Reintentar».
// - Una respuesta vieja que llega tarde se descarta (no pisa una carga más nueva).
export function useLoad(fetcher, deps = [], { skip = false } = {}) {
  const [state, setState] = useState({ data: undefined, error: null, loading: !skip, loaded: false })
  const seq = useRef(0)
  const f = useRef(fetcher)
  f.current = fetcher
  const run = useCallback(() => {
    if (skip) return Promise.resolve()
    const n = ++seq.current
    setState((s) => ({ ...s, loading: true }))
    return Promise.resolve()
      .then(() => f.current())
      .then((res) => {
        if (n !== seq.current) return
        if (res && typeof res === 'object' && 'error' in res && res.error) throw res.error
        setState({ data: res && typeof res === 'object' && 'data' in res ? res.data : res, error: null, loading: false, loaded: true })
      })
      .catch((e) => { if (n === seq.current) setState((s) => ({ ...s, error: e || new Error('Error de carga'), loading: false })) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skip, ...deps])
  useEffect(() => { run() }, [run])
  return { ...state, reload: run }
}

// Para cargas existentes con useState: aplica el dato solo si la consulta salió bien; ante un error conserva lo anterior
// y avisa con setErr(true) (en vez de dejar una lista vacía como si no hubiera nada).
export function loadInto(query, set, setErr) {
  return Promise.resolve(query)
    .then(({ data, error }) => { if (error) throw error; set(data); setErr?.(false) })
    .catch(() => setErr?.(true))
}
