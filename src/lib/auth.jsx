import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { supabase } from './supabase'

const Ctx = createContext(null)
const KEY = 'vinka-company'
const MODE_KEY = 'vinka-modo' // asesores: 'asesorias' o 'reclutamiento'
const readMode = () => { try { return localStorage.getItem(MODE_KEY) === 'reclutamiento' ? 'reclutamiento' : 'asesorias' } catch { return 'asesorias' } }

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [candidate, setCandidate] = useState(null)
  const [company, setCompany] = useState(null)
  const [companies, setCompanies] = useState([])
  const [isAdmin, setIsAdmin] = useState(false)
  const [advisor, setAdvisor] = useState(null)
  const [loading, setLoading] = useState(true)
  const [recovery, setRecovery] = useState(false)
  const [mode, setModeState] = useState(readMode)

  // Error al leer la cuenta (servidor o conexión): se distingue de «no existe». Ante un error no se cambia nada de lo ya
  // cargado (no se crea empresa, no se manda al formulario inicial ni se marca al asesor como inactivo) y se ofrece reintentar.
  const [loadError, setLoadError] = useState(false)
  const load = useCallback(async (sess) => {
    if (!sess?.user) {
      setProfile(null); setCandidate(null); setCompany(null); setCompanies([]); setIsAdmin(false); setAdvisor(null); setLoadError(false)
      return
    }
    const uid = sess.user.id
    const ok = (r) => { if (r.error) throw r.error; return r.data }
    try {
      // Todo se lee primero y se aplica junto al final: una falla a mitad de camino no deja la cuenta a medias
      const [p, a] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', uid).maybeSingle().then(ok),
        supabase.from('admins').select('user_id').eq('user_id', uid).maybeSingle().then(ok),
      ])
      let next = { candidate: null, company: null, companies: [], advisor: null }
      const pick = (ms) => {
        const list = (ms || []).filter((m) => m.companies).map((m) => ({ ...m.companies, member_role: m.role, inherited: !!m.inherited }))
        let saved = ''
        try { saved = localStorage.getItem(KEY) || '' } catch { /* sin almacenamiento */ }
        return { companies: list, company: list.find((c) => c.id === saved) || list[0] || null }
      }
      if (p?.role === 'advisor') {
        // Asesor: sus asesorías y, si VINKA le creó su espacio de reclutamiento, también su consultora
        const [adv, ms] = await Promise.all([
          supabase.from('advisors').select('*').eq('user_id', uid).maybeSingle().then(ok),
          supabase.rpc('my_companies').then(ok),
        ])
        next = { ...next, advisor: adv || null, ...pick(ms) }
      } else if (p?.role === 'candidate') {
        next.candidate = await supabase.from('candidate_profiles').select('*').eq('user_id', uid).maybeSingle().then(ok)
      } else if (p?.role === 'company') {
        // Una cuenta está en una sola empresa; si es una consultora (matriz), además maneja a sus clientes. Se recuerda la última elegida.
        const fetchAll = () => supabase.rpc('my_companies').then(ok)
        let ms = await fetchAll()
        // Primer ingreso tras confirmar correo: crear la empresa con los datos del registro (solo con una lectura exitosa y vacía)
        const pending = sess.user.user_metadata?.company
        if (!ms?.length && pending?.legal_name) {
          const { error } = await supabase.from('companies').insert({ ...pending, owner_id: uid })
          if (!error) {
            await supabase.auth.updateUser({ data: { company: null } })
            ms = await fetchAll()
          }
        }
        next = { ...next, ...pick(ms) }
      }
      setProfile(p); setIsAdmin(!!a); setAdvisor(next.advisor); setCandidate(next.candidate); setCompanies(next.companies); setCompany(next.company)
      setLoadError(false)
    } catch {
      setLoadError(true)
    }
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session); await load(data.session); setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((event, sess) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
      setSession(sess)
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') {
        setTimeout(() => load(sess), 0)
      }
    })
    return () => sub.subscription.unsubscribe()
  }, [load])

  const refresh = useCallback(() => load(session), [load, session])
  const switchCompany = useCallback((id) => {
    const c = companies.find((x) => x.id === id)
    if (!c) return
    try { localStorage.setItem(KEY, id) } catch { /* sin almacenamiento */ }
    setCompany(c)
  }, [companies])
  const signOut = async () => { await supabase.auth.signOut(); setRecovery(false) }
  const setMode = useCallback((m) => {
    try { localStorage.setItem(MODE_KEY, m) } catch { /* sin almacenamiento */ }
    setModeState(m)
  }, [])
  // Un asesor con espacio de reclutamiento actúa también como empresa (su consultora), sin cambiar de modo
  const actsAs = profile?.role === 'advisor' ? (company ? 'company' : 'advisor') : profile?.role

  return (
    <Ctx.Provider value={{ session, user: session?.user, loadError, profile, candidate, company, companies, switchCompany, isAdmin, advisor, loading, refresh, signOut, recovery, setRecovery, mode, setMode, actsAs }}>
      {children}
    </Ctx.Provider>
  )
}

export const useAuth = () => useContext(Ctx)

/** «Volver a mis vacantes»: la empresa las tiene en el inicio; el asesor, en /vacantes (su inicio junta todo) */
export const useVacanciesHome = () => (useContext(Ctx)?.profile?.role === 'advisor' ? '/vacantes' : '/')
