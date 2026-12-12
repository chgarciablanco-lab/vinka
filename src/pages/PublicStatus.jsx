import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase, errMsg } from '../lib/supabase'
import { fmtDayLong, fmtTime } from '../lib/dates'
import { ErrorBox, Spinner, Svg } from '../components/ui'
import { LoadError } from '../components/LoadError'
import { useEmailChannel } from '../lib/emailChannel'
import { PrivacyRequestForm, PrivacyRequestList } from '../components/PrivacyRequest'

// «Tu proceso»: página del postulante SIN cuenta. Con su enlace personal ve en qué etapa va, lo que tiene pendiente
// (entrevista o carta oferta) y el resultado. Muestra lo justo: nombre de pila, empresa, cargo y etapa.
const STEPS = ['Postulación recibida', 'En revisión', 'Entrevista', 'Oferta', 'Resultado']
const fmtDate = (d) => (d ? new Date(d.length === 10 ? d + 'T12:00:00' : d).toLocaleDateString('es-CL', { day: 'numeric', month: 'long' }) : '')

export default function PublicStatus() {
  const { token } = useParams()
  const [d, setD] = useState()
  const [err, setErr] = useState('')
  const [tries, setTries] = useState(0)
  const { real: mailReal } = useEmailChannel()
  // Solo se promete correo cuando el correo llega de verdad; si no, se invita a volver a esta página
  const notice = mailReal ? 'Te avisaremos por correo.' : 'Vuelve a esta página para ver las novedades (guárdala en tus favoritos).'
  useEffect(() => {
    setD(undefined)
    supabase.rpc('public_ext_status', { p_token: token }).then(({ data, error }) => setD(error ? 'error' : data || null), () => setD('error'))
  }, [token, tries])
  useEffect(() => { if (d?.company) document.title = `Tu proceso · ${d.company.display_name} · VINKA` }, [d])

  if (d === undefined) return <Spinner />
  const shell = (children) => (
    <div className="mx-auto flex min-h-full w-full max-w-md flex-col gap-4 bg-[#FAF7F9] px-5 pb-10 pt-8">
      <span className="font-display text-[20px] font-bold tracking-wide">VINKA</span>
      {children}
      <p className="mt-auto pt-6 text-center text-xs leading-relaxed text-tinta-suave">No necesitas crear una cuenta. Este enlace es personal: no lo compartas.<br />VINKA nunca te pedirá pagar para postular ni para ser contratado/a.</p>
    </div>
  )
  if (d === 'error') return shell(<LoadError what="tu proceso" onRetry={() => setTries((t) => t + 1)} />)
  if (!d) return shell(
    <div className="card flex flex-col gap-2 p-5">
      <h1 className="text-[19px] font-bold">Este enlace no es válido</h1>
      <p className="text-sm text-tinta-2">Puede que la empresa lo haya cambiado. Escríbele para que te envíe el enlace actualizado.</p>
    </div>
  )

  const co = d.company.display_name
  const iv = d.interview, of = d.offer
  const hired = d.stage === 'contratado', out = d.stage === 'descartado'
  // La etapa visible considera lo pendiente: con una entrevista propuesta ya está en «Entrevista» aunque la empresa no haya movido la etapa
  const step = hired || out ? 5 : Math.max(d.step, of && of.status === 'enviada' ? 4 : 0, iv ? 3 : 0)

  // Lo que la persona tiene que hacer ahora (o el resultado)
  let action = null
  if (hired) action = (
    <div className="rounded-2xl border border-[#A9D9BC] bg-[#EAF6EF] p-4 text-[15px] leading-relaxed text-[#134A2B]">
      <b>¡Felicitaciones! Quedaste seleccionado/a.</b> {co} se pondrá en contacto contigo para los próximos pasos (contrato y fecha de inicio).
      {of && <Link to={of.path} className="mt-3 flex font-semibold text-[#134A2B] underline">Ver mi carta oferta</Link>}
    </div>
  )
  else if (out) action = (
    <div className="card flex flex-col gap-2 p-4 text-[15px] leading-relaxed">
      <b>{co} decidió avanzar con otras personas.</b>
      <span className="text-tinta-2">Gracias por tu interés y por el tiempo que dedicaste a este proceso. Te deseamos mucho éxito en tu búsqueda.</span>
    </div>
  )
  else if (of && of.status === 'aceptada') action = (
    <div className="rounded-2xl border border-[#A9D9BC] bg-[#EAF6EF] p-4 text-[15px] leading-relaxed text-[#134A2B]">
      <b>Aceptaste la oferta.</b> {co} confirmará tu ingreso y se pondrá en contacto contigo para el contrato y la fecha de inicio.
      <Link to={of.path} className="mt-3 flex font-semibold text-[#134A2B] underline">Ver mi carta oferta</Link>
    </div>
  )
  else if (of && of.status === 'enviada') action = (
    <div className="card flex flex-col gap-2 border-naranja p-4">
      <span className="text-xs font-semibold uppercase tracking-wide text-naranja-texto">Tienes una carta oferta</span>
      <span className="text-[15px]"><b>{of.position}</b>{of.expires_on && <> · responde antes del {fmtDate(of.expires_on)}</>}</span>
      <Link to={of.path} className="btn mt-1">Ver y responder la carta oferta</Link>
    </div>
  )
  else if (of && ['rechazada', 'vencida'].includes(of.status)) action = (
    <div className="card p-4 text-sm leading-relaxed text-tinta-2">{of.status === 'rechazada' ? 'No aceptaste la carta oferta.' : 'La carta oferta venció sin respuesta.'} Si tienes dudas, contáctate con {co}.</div>
  )
  else if (iv) action = (
    <div className="card flex flex-col gap-2 p-4">
      <span className="text-xs font-semibold uppercase tracking-wide text-rosa-texto">{iv.status === 'confirmada' ? 'Entrevista confirmada' : iv.status === 'pide_otro' ? 'Pediste otro horario' : 'Te propusieron una entrevista'}</span>
      {iv.status === 'pide_otro'
        ? <span className="text-sm text-tinta-2">{co} te propondrá un nuevo horario. {notice}</span>
        : <span className="text-[15px]"><b className="first-letter:uppercase">{fmtDayLong(iv.starts_at)}</b> a las {fmtTime(iv.starts_at)} · {iv.mode === 'online' ? 'por videollamada' : [iv.address, iv.comuna].filter(Boolean).join(', ') || 'presencial'}</span>}
      {iv.status !== 'pide_otro' && <Link to={iv.path} className={iv.status === 'propuesta' ? 'btn mt-1' : 'btn-sec mt-1'}>{iv.status === 'propuesta' ? 'Confirmar o pedir otro horario' : 'Ver detalles de la entrevista'}</Link>}
    </div>
  )
  else action = (
    <div className="card p-4 text-sm leading-relaxed text-tinta-2">Por ahora no tienes nada pendiente. {co} está revisando las postulaciones; cuando avance tu proceso, lo verás aquí. {notice}</div>
  )

  return shell(<>
    <div className="flex flex-col gap-1">
      <h1 className="font-display text-[22px] font-bold leading-tight">Hola {d.first_name}, este es tu proceso</h1>
      <p className="text-[15px] text-tinta-2">Postulación a <b>{d.job_title || 'una vacante'}</b> en <b>{co}</b></p>
    </div>
    {action}
    <ol className="card flex flex-col p-4" aria-label="Etapas del proceso">
      {/* Descartado/a: no sabemos hasta dónde llegó, así que solo se muestra el inicio y el cierre (sin marcar etapas que no vivió) */}
      {STEPS.map((s, i) => [s, i + 1]).filter(([, n]) => !out || n === 1 || n === 5).map(([s, n]) => {
        const done = n < step, now = n === step
        const label = n === 5 && hired ? 'Seleccionado/a' : n === 5 && out ? 'Proceso cerrado' : n === 4 && of?.status === 'aceptada' && !hired ? 'Oferta aceptada' : s
        return (
          <li key={s} className="flex gap-3" aria-current={now ? 'step' : undefined}>
            <div className="flex flex-col items-center">
              <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${done ? 'bg-rosa-accion text-white' : now ? (out ? 'bg-[#6B5F6E] text-white' : 'bg-naranja text-white') : 'border border-linea bg-white text-tinta-suave'}`}>
                {done ? <Svg name="check" size={14} /> : now && out ? <Svg name="x" size={13} /> : now && hired ? <Svg name="check" size={14} /> : n}
              </span>
              {n < 5 && <span className={`my-0.5 w-0.5 flex-1 ${done && !out ? 'bg-rosa-accion' : 'bg-[#EEE3EA]'}`} style={{ minHeight: 18 }} />}
            </div>
            <div className={`flex flex-col pb-3 ${now ? '' : 'pt-0.5'}`}>
              <span className={`text-[15px] ${now ? 'font-bold' : done ? 'font-medium' : 'text-tinta-suave'}`}>{label}</span>
              {now && <span className="text-xs text-tinta-suave">{out || hired ? `desde el ${fmtDate(d.since)}` : 'Etapa actual'}</span>}
            </div>
          </li>
        )
      })}
    </ol>
    <TusDatos token={token} co={co} source={d.source} requests={d.privacy_requests || []} />
  </>)
}

// Aviso de privacidad y canal de derechos para quien no tiene cuenta (Ley 21.719: deber de información y fuente de los datos)
function TusDatos({ token, co, source, requests = [] }) {
  const [open, setOpen] = useState(false)
  const [sentOnce, setSentOnce] = useState(false)
  // La solicitud recién enviada se muestra en la lista sin esperar a recargar la página
  const [mine, setMine] = useState([])
  const all = [...mine.filter((m) => !requests.some((r) => r.id === m.id)), ...requests]
  const generic = !source || ['Importación', 'Otro portal', 'Otro'].includes(source)
  const origin = source === 'Página de empleos' ? 'cuando postulaste en su página de empleos' : source === 'VINKA' ? 'cuando postulaste en VINKA'
    : generic ? 'desde otro portal o canal de empleo donde postulaste' : `desde ${source}, donde postulaste`
  // Ver una respuesta en este enlace queda registrado como su comunicación (una sola vez)
  useEffect(() => { if (requests.some((r) => r.resolved_at)) supabase.rpc('public_privacy_seen', { p_token: token }).then(() => {}, () => {}) }, [token, requests])
  const send = async (kind, detail, key) => {
    const { data, error } = await supabase.rpc('public_privacy_request', { p_token: token, p_kind: kind, p_detail: detail, p_key: key })
    if (error) throw new Error(errMsg(error))
    return data
  }
  return (
    <section className="card flex flex-col gap-2 p-4 text-[13px] leading-relaxed text-tinta-2" aria-label="Tus datos personales" data-testid="tus-datos">
      <b className="text-[14px] text-tinta">Tus datos personales</b>
      <span>{co} es responsable de tus datos para este proceso de selección y usa VINKA como plataforma. Los obtuvo {origin}. Se eliminan 12 meses después de tu última etapa si no creas una cuenta.</span>
      <span>Puedes pedir verlos, corregirlos o borrarlos, u oponerte a su uso. Es gratis. <Link to="/legal/privacidad" className="font-semibold text-rosa-texto underline">Política de privacidad</Link></span>
      <PrivacyRequestList items={all} />
      {open ? <PrivacyRequestForm onSend={send} onDone={(r) => { setSentOnce(true); if (r?.id) setMine((m) => (m.some((x) => x.id === r.id) ? m : [{ id: r.id, kind: r.kind, status: 'recibida', due_at: r.due_at }, ...m])) }} /> : <button className="btn-sec h-11 text-sm" onClick={() => setOpen(true)}>{sentOnce || requests.length ? 'Hacer otra solicitud' : 'Hacer una solicitud sobre mis datos'}</button>}
    </section>
  )
}
