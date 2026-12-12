import { useCallback, useEffect, useState } from 'react'
import { ADVISOR_ACTIVE } from './Hub'
import { supabase, errMsg } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { Empty, ErrorBox, Logo, Screen, Spinner, Svg, Toast } from '../../components/ui'
import { Dossier, NextStep, TeamNotes } from '../../components/Dossier'
import { TopIcons } from './Hub'
import { markAdvisorRead, refreshAdvisorUnread, useAdvisorUnread } from '../../lib/advisorUnread'
import { SERVICE_STATUS } from '../candidate/Advisory'

const fmt = (d) => new Date(d).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' })

/** Primera vez: acuerdo de confidencialidad y no captación de clientes */
export function AdvisorTerms() {
  const { refresh, signOut } = useAuth()
  const [ok, setOk] = useState(false)
  const [err, setErr] = useState('')
  const accept = async () => {
    const { error } = await supabase.rpc('accept_advisor_terms')
    if (error) return setErr(errMsg(error))
    refresh()
  }
  return (
    <div className="mx-auto flex min-h-full w-full max-w-md flex-col gap-4 bg-rosa-fondo px-6 pb-10 pt-12">
      <Logo />
      <h1 className="text-[24px] font-bold leading-tight">Bienvenido/a al equipo de asesores de VINKA</h1>
      <p className="text-[15px] leading-relaxed text-tinta-2">Antes de empezar, lee y acepta el acuerdo de trabajo con las personas que asesoras:</p>
      <ol className="card flex list-decimal flex-col gap-2.5 p-4 pl-9 text-sm leading-relaxed">
        <li>Las personas que atiendes son clientes de VINKA. Toda la comunicación, los archivos y las entregas se hacen dentro de la app.</li>
        <li>No pedirás ni compartirás teléfonos, correos, redes sociales u otros medios de contacto fuera de VINKA, ni ofrecerás servicios por tu cuenta a estas personas, durante el servicio ni después.</li>
        <li>Los pagos los gestiona solo VINKA. No recibirás pagos directos de las personas asesoradas.</li>
        <li>Usarás la información del perfil y los documentos solo para la asesoría y la mantendrás confidencial (Ley 19.628 y Ley 21.719).</li>
        <li>No harás promesas de contratación ni discriminarás por motivos que prohíbe el Código del Trabajo.</li>
        <li>VINKA puede revisar las conversaciones para resguardar la calidad del servicio, y suspender tu cuenta si no cumples este acuerdo.</li>
      </ol>
      <label className="flex items-start gap-2.5 rounded-xl border border-rosa-borde bg-white p-3 text-[13px] leading-snug">
        <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#D02E72]" />
        Leí y acepto el acuerdo de confidencialidad y no captación de clientes de VINKA.
      </label>
      <ErrorBox>{err}</ErrorBox>
      <button className="btn" disabled={!ok} onClick={accept}>Aceptar y continuar</button>
      <button className="btn-sec" onClick={signOut}>Cerrar sesión</button>
    </div>
  )
}

/** Cambio de contraseña obligatorio para cuentas entregadas por VINKA con clave temporal */
export function ForcePassword() {
  const { refresh, signOut } = useAuth()
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async (e) => {
    e.preventDefault(); setErr('')
    if (pw.length < 8) return setErr('La contraseña debe tener al menos 8 caracteres.')
    if (pw !== pw2) return setErr('Las contraseñas no coinciden.')
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password: pw })
    if (error) { setBusy(false); return setErr(errMsg(error)) }
    const { error: e2 } = await supabase.rpc('password_changed')
    setBusy(false)
    if (e2) return setErr('Tu contraseña nueva quedó guardada, pero no pudimos registrarlo. Toca de nuevo «Guardar» con la misma contraseña.')
    refresh()
  }
  return (
    <form onSubmit={save} className="mx-auto flex min-h-full w-full max-w-md flex-col gap-4 bg-rosa-fondo px-6 pb-10 pt-12">
      <Logo />
      <h1 className="text-[24px] font-bold leading-tight">Crea tu contraseña</h1>
      <p className="text-[15px] leading-relaxed text-tinta-2">Entraste con una clave temporal entregada por VINKA. Elige una contraseña propia para seguir.</p>
      <label className="flex flex-col gap-1.5"><span className="label">Nueva contraseña</span><input className="input" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
      <label className="flex flex-col gap-1.5"><span className="label">Repítela</span><input className="input" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></label>
      <ErrorBox>{err}</ErrorBox>
      <button className="btn" disabled={busy}>{busy ? 'Guardando…' : 'Guardar contraseña'}</button>
      <button type="button" className="btn-sec" onClick={signOut}>Cerrar sesión</button>
    </form>
  )
}

function Profile({ r }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-xl bg-[#FAF7F9] p-3 text-sm text-tinta-2">
      <span><b>{r.headline || 'Sin cargo definido'}</b>{r.comuna ? ` · ${r.comuna}` : ''}{r.region ? `, ${r.region}` : ''}</span>
      {r.areas?.length > 0 && <span className="text-xs text-tinta-3">Áreas de interés: {r.areas.join(', ')}</span>}
      {r.has_experience === false && <span className="text-xs">Busca su primer empleo</span>}
      {(r.experiences || []).map((x, i) => <span key={i} className="text-xs">• {x.role} en {x.company} ({x.from || '?'} a {x.current ? 'hoy' : x.to || '?'}){x.description ? ` — ${x.description}` : ''}</span>)}
      {(r.education || []).map((x, i) => <span key={'e' + i} className="text-xs">• {x.title}{x.institution ? `, ${x.institution}` : ''}{x.status ? ` (${x.status})` : ''}</span>)}
      {r.skills?.length > 0 && <span className="text-xs">Habilidades: {r.skills.join(', ')}</span>}
      {r.bio && <span className="text-xs italic">«{r.bio}»</span>}
    </div>
  )
}

/** Panel del asesor/a: solo ve las asesorías que VINKA le asignó, sin datos de contacto */
/** Conversación general con el equipo de VINKA (dudas, disponibilidad, temas que no son de una asesoría) */
export function AdvisorTeam({ filter = null }) {
  // Con el chat del equipo a la vista, sus mensajes quedan leídos
  useEffect(() => { markAdvisorRead('team', true); const t = setInterval(() => refreshAdvisorUnread().then(() => markAdvisorRead('team')), 20000); return () => clearInterval(t) }, [])
  return (
    <Screen className="bg-[#FAF7F9]" wide>
      <div className="safe-t flex items-start justify-between gap-3 px-5 pb-3 pt-2 lg:px-8 lg:pt-6"><div><h1 className="text-[22px] font-bold">{filter ? 'Chats' : 'Equipo VINKA'}</h1><p className="text-[13px] text-tinta-3">{filter ? 'Equipo VINKA: tus' : 'Tus'} notas y conversaciones con la administración. Incluye las notas de cada asesoría.</p></div>{filter && <TopIcons />}</div>
      {filter}
      <div className="px-5 pb-28 lg:px-8 lg:pb-10"><TeamNotes as="advisor" /></div>
    </Screen>
  )
}

/** Entregar: el botón solo se habilita cuando está listo todo lo que se vendió (lo mismo que valida la base de datos) */
function DeliverButton({ r, note, setNote, onDeliver, refresh = 0 }) {
  const [items, setItems] = useState(null)
  useEffect(() => {
    const get = () => supabase.rpc('service_progress', { p_id: r.id }).then(({ data, error }) => { if (!error) setItems(data || []) })
    get(); const t = setInterval(get, 20000); return () => clearInterval(t)
  }, [r.id, refresh])
  const missing = (items || []).filter((x) => !x.ok)
  const ready = items != null && missing.length === 0
  return (
    <>
      {items != null && !ready && (
        <div className="rounded-xl bg-[#FEF3F2] px-3 py-2.5 text-xs leading-snug text-[#912018]">
          <b>Aún no puedes entregar.</b> Falta: {missing.map((x) => `${x.label} (${x.have} de ${x.need})`).join(' · ')}.
        </div>
      )}
      <textarea className="textarea h-20" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} disabled={!ready} placeholder="Mensaje final para la persona: qué le entregaste y próximos pasos" />
      <button className="btn" disabled={!ready} aria-disabled={!ready} onClick={onDeliver}>{items == null ? 'Revisando requisitos…' : ready ? 'Marcar como entregada' : `Marcar como entregada · ${items.length - missing.length} de ${items.length} listo`}</button>
    </>
  )
}

export default function AdvisorHome() {
  const { profile } = useAuth()
  const [list, setList] = useState(null)
  const [err, setErr] = useState('')
  const caso = new URLSearchParams(window.location.search).get('caso')
  const [open, setOpen] = useState(caso)
  const unread = useAdvisorUnread()
  // Con el caso abierto (y su chat a la vista), sus mensajes quedan leídos
  useEffect(() => {
    if (!open) return undefined
    markAdvisorRead(`req:${open}`, true)
    const t = setInterval(() => refreshAdvisorUnread().then(() => markAdvisorRead(`req:${open}`)), 20000)
    return () => clearInterval(t)
  }, [open])
  const hasData = !!list
  useEffect(() => { if (caso && hasData) setTimeout(() => document.getElementById(`caso-${caso}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 100) }, [caso, hasData])
  const [note, setNote] = useState('')
  const [prog, setProg] = useState(0)
  const [toast, setToast] = useState('')
  const [q, setQ] = useState('')
  const [fst, setFst] = useState('activas')
  const [fsvc, setFsvc] = useState('')
  const [limit, setLimit] = useState(20)
  const load = useCallback(() => {
    supabase.rpc('advisor_requests').then(({ data, error }) => { if (error) { setErr(errMsg(error)); setList((x) => x ?? null); return } setList(data || []) })
  }, [])
  useEffect(() => { load() }, [load])
  const deliver = async (r) => {
    setErr('')
    const { error } = await supabase.rpc('advisor_deliver', { p_id: r.id, p_note: note })
    if (error) return setErr(errMsg(error))
    setNote(''); setToast('Asesoría marcada como entregada'); load()
  }
  const ACTIVE = ADVISOR_ACTIVE
  const qn = q.trim().toLowerCase()
  const shown = (list || []).filter((r) => r.id === caso || (fst === 'activas' ? ACTIVE.includes(r.status) : fst ? r.status === fst : true)
    && (!fsvc || r.service_id === fsvc)
    && (!qn || `${r.name} ${r.service} ${r.goal} ${r.headline || ''} ${r.comuna || ''}`.toLowerCase().includes(qn)))
  const count = (k) => (list || []).filter((r) => (k === 'activas' ? ACTIVE.includes(r.status) : k ? r.status === k : true)).length

  const card = (r) => {
    const st = SERVICE_STATUS[r.status] || [r.status, 'bg-[#F4EEF2]']
    const isOpen = open === r.id
    return (
      <div key={r.id} id={`caso-${r.id}`} className={`card flex flex-col gap-2.5 p-4 ${r.id === caso ? 'ring-2 ring-morado' : ''}`}>
        <button className="flex items-start justify-between gap-2 text-left" onClick={() => setOpen(isOpen ? null : r.id)}>
          <span className="flex flex-col"><span className="text-[15px] font-semibold">{r.name}</span><span className="text-xs text-tinta-3">{r.service} · asignada el {fmt(r.created_at)}{r.messages ? ` · ${r.messages} ${r.messages === 1 ? 'mensaje' : 'mensajes'}` : ''}</span></span>
          <span className="flex shrink-0 items-center gap-1.5">
            {unread.by_request[r.id] > 0 && <span className="flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-rosa-accion px-1.5 text-[12px] font-bold text-white" aria-label={`${unread.by_request[r.id]} mensajes sin leer`}>{unread.by_request[r.id]}</span>}
            <span className={`pill ${st[1]}`}>{st[0]}</span>
          </span>
        </button>
        <NextStep next={r.next} />
        {isOpen && (
          <>
            {r.goal && <div className="rounded-xl bg-[#F7F0FB] px-3 py-2.5 text-sm text-[#4A2163]"><b>Lo que busca:</b> {r.goal}</div>}
            <span className="text-xs text-tinta-3">Toda la asesoría ocurre en el chat de VINKA. Para sesiones online, comparte el enlace de la reunión en el chat.</span>
            {r.status !== 'en_curso' && r.status !== 'entregada' && <div className="rounded-xl bg-naranja-palido px-3 py-2.5 text-xs text-naranja-texto">VINKA está coordinando el pago. Puedes presentarte por el chat, pero la asesoría comienza cuando la solicitud pase a «En curso».</div>}
            <Profile r={r} />
            {r.service_id === 'completa' && <div className="rounded-xl bg-[#EFF9F2] px-3 py-2.5 text-xs leading-snug text-[#134A2B]"><b>Seguimiento de 2 semanas:</b> por el chat de esta asesoría. Registra cada seguimiento en el historial (tipo «Seguimiento»).</div>}
            <Dossier r={r} as="advisor" counts={{ messages: r.messages }} onProgress={() => setProg((n) => n + 1)} />
            {r.status === 'en_curso' && (
              <div className="flex flex-col gap-2 border-t border-[#F1E7ED] pt-3">
                <span className="text-[13px] font-semibold">¿Terminaste la asesoría?</span>
                <span className="text-xs text-tinta-3">Solo puedes entregar cuando arriba esté listo todo lo que se vendió. VINKA revisa la calidad y recién ahí la persona recibe el aviso de «terminada».</span>
                <DeliverButton r={r} note={note} setNote={setNote} onDeliver={() => deliver(r)} refresh={prog} />
              </div>
            )}
          </>
        )}
      </div>
    )
  }

  return (
    <Screen className="bg-[#FAF7F9]" wide>
      <div className="safe-t flex items-start justify-between gap-3 px-5 pb-3 pt-2 lg:px-8 lg:pt-6">
        <div><h1 className="text-[22px] font-bold">Mis asesorías</h1>
        <p className="text-[13px] text-tinta-3">Aquí ves solo las asesorías que VINKA te asignó.</p></div>
        <TopIcons />
      </div>
      <div className="flex flex-col gap-3 px-5 pb-28 lg:px-8 lg:pb-10">
        <ErrorBox>{err}</ErrorBox>
        {list == null ? <Spinner /> : list.length === 0 ? (
          <Empty title="Aún no tienes asesorías asignadas">Cuando VINKA te asigne una, te llegará un aviso y aparecerá aquí.</Empty>
        ) : (
          <>
            <div className="flex flex-col gap-2">
              <label className="relative"><span className="sr-only">Buscar</span><Svg name="search" size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-tinta-suave" />
                <input className="input pl-9" placeholder="Buscar por nombre, cargo, comuna u objetivo" value={q} onChange={(e) => { setQ(e.target.value); setLimit(20) }} /></label>
              <div className="flex flex-wrap gap-1.5">
                {[['activas', 'Activas'], ['entregada', 'Por revisar VINKA'], ['aprobada', 'Finalizadas'], ['cancelada', 'Canceladas'], ['', 'Todas']].map(([k, l]) => (
                  <button key={k} className={`chip h-9 text-[13px] ${fst === k ? 'chip-on' : ''}`} onClick={() => { setFst(k); setLimit(20) }}>{l} ({count(k)})</button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[['', 'Todos los servicios'], ['cv', 'Revisión de CV'], ['busqueda', 'Búsqueda'], ['completa', 'Completa']].map(([k, l]) => (
                  <button key={k} className={`chip h-8 text-[12px] ${fsvc === k ? 'chip-on' : ''}`} onClick={() => { setFsvc(k); setLimit(20) }}>{l}</button>
                ))}
              </div>
            </div>
            <span className="text-xs text-tinta-suave">{shown.length} asesorías</span>
            {shown.length === 0 && <p className="py-6 text-center text-sm text-tinta-3">No hay asesorías con estos filtros.</p>}
            {shown.slice(0, limit).map(card)}
            {shown.length > limit && <button className="btn-sec" onClick={() => setLimit(limit + 20)}>Ver más ({shown.length - limit} restantes)</button>}
          </>
        )}
        <div className="mt-2 flex gap-2 rounded-xl bg-white p-3 text-xs leading-snug text-tinta-3"><Svg name="shield" size={18} className="shrink-0" />Recuerda: toda la comunicación y los archivos van por VINKA. No compartas datos de contacto ni recibas pagos directos.</div>
      </div>
      <Toast msg={toast} onDone={() => setToast('')} />
    </Screen>
  )
}
