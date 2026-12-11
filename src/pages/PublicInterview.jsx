import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { supabase, errMsg } from '../lib/supabase'
import { calendarLinks, fmtDayLong, fmtTime, minutes } from '../lib/dates'
import { ErrorBox, Field, Spinner, Svg } from '../components/ui'
import { StatusLink } from '../components/StatusLink'
import { LoadError } from '../components/LoadError'

// Página del postulante SIN cuenta: ve la entrevista que le propuso la empresa y la confirma o pide otro horario.
// Solo funciona con su enlace personal; muestra lo justo (empresa, vacante, día, hora y lugar).
export default function PublicInterview() {
  const { token } = useParams()
  const [d, setD] = useState()
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [other, setOther] = useState(false)
  const [note, setNote] = useState('')

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('public_ext_interview', { p_token: token })
    // Falla del servidor o de la conexión ≠ enlace inválido: se ofrece reintentar en el mismo enlace
    if (error) setD('error'); else setD(data || null)
  }, [token])
  useEffect(() => { load() }, [load])
  useEffect(() => { if (d?.company) document.title = `Entrevista · ${d.company} · VINKA` }, [d])

  const respond = async (action) => {
    setErr(''); setBusy(true)
    const { error } = await supabase.rpc('public_ext_interview_respond', { p_token: token, p_action: action, p_note: action === 'otro' ? note : '' })
    setBusy(false)
    if (error) return setErr(errMsg(error))
    setOther(false); load()
  }

  if (d === undefined) return <Spinner />
  const shell = (children) => (
    <div className="mx-auto flex min-h-full w-full max-w-md flex-col gap-4 bg-[#FAF7F9] px-5 pb-10 pt-8">
      <span className="font-display text-[20px] font-bold tracking-wide">VINKA</span>
      {children}
      {d && d !== 'error' && <StatusLink kind="entrevista" token={token} />}
      <p className="mt-auto pt-6 text-center text-xs leading-relaxed text-tinta-suave">VINKA nunca te pedirá pagar para postular ni para ser contratado/a.</p>
    </div>
  )
  if (d === 'error') return shell(<LoadError what="tu entrevista" onRetry={() => { setD(undefined); load() }} />)
  if (!d) return shell(
    <div className="card flex flex-col gap-2 p-5">
      <h1 className="text-[19px] font-bold">Este enlace no es válido</h1>
      <p className="text-sm text-tinta-2">Revisa que esté completo. Si esperabas una entrevista, escríbele a la empresa para que te envíe un enlace nuevo.</p>
    </div>,
  )

  const place = d.mode === 'online' ? (d.meeting_url ? (d.status === 'confirmada' ? 'Videollamada' : 'Videollamada (verás el enlace al confirmar)') : 'Videollamada (la empresa te enviará el enlace)') : [d.address, d.comuna].filter(Boolean).join(', ')
  const cal = calendarLinks({ title: `Entrevista con ${d.company}${d.job_title ? ` · ${d.job_title}` : ''}`, start: d.starts_at, end: d.ends_at,
    location: d.mode === 'online' ? d.meeting_url || 'Online' : place, details: d.notes || '', uid: d.cal_uid })
  const status = {
    propuesta: null,
    confirmada: ['bg-[#EAF6EF] border-[#A9D9BC] text-[#134A2B]', <><b>¡Confirmaste tu entrevista!</b> {d.company} ya lo sabe. Si después no puedes, pide otro horario aquí mismo.</>],
    pide_otro: ['bg-naranja-palido border-[#F5C892] text-[#4A2A00]', <><b>Pediste otro horario.</b> {d.company} te enviará una nueva propuesta.{d.candidate_note && <> Tu comentario: “{d.candidate_note}”</>}</>],
    cancelada: ['bg-[#FEF3F2] border-[#F4C7C3] text-[#912018]', <><b>{d.company} canceló esta entrevista.</b>{d.cancel_reason && <> Motivo: {d.cancel_reason}.</>} Si te proponen otro horario, te llegará un enlace nuevo.</>],
    realizada: ['bg-white border-linea text-tinta-2', 'Esta entrevista ya se realizó.'],
  }[d.status]

  return shell(<>
    <div className="flex flex-col gap-1">
      <span className="text-sm text-tinta-3">Hola, {d.first_name}</span>
      <h1 className="font-display text-[24px] font-bold leading-tight">{d.company} te propone una entrevista</h1>
      {d.job_title && <span className="text-[15px] text-tinta-2">Para el cargo de <b>{d.job_title}</b></span>}
    </div>
    {status && <div className={`rounded-2xl border p-4 text-sm leading-relaxed ${status[0]}`}>{status[1]}</div>}
    <div className="card flex flex-col gap-3 p-5">
      <div className="flex items-start gap-3"><Svg name="calendar" size={22} className="mt-0.5 shrink-0 text-rosa-accion" />
        <div className="flex flex-col"><span className="font-semibold">{fmtDayLong(d.starts_at)}</span><span className="text-sm text-tinta-2">{fmtTime(d.starts_at)} a {fmtTime(d.ends_at)} ({minutes(d.starts_at, d.ends_at)} min) · hora de Chile</span></div>
      </div>
      <div className="flex items-start gap-3"><Svg name={d.mode === 'online' ? 'video' : 'building'} size={22} className="mt-0.5 shrink-0 text-rosa-accion" />
        <div className="flex min-w-0 flex-col"><span className="font-semibold">{d.mode === 'online' ? 'Online' : 'Presencial'}</span><span className="break-words text-sm text-tinta-2">{place}</span>
          {d.mode === 'online' && d.meeting_url && d.status === 'confirmada' && <a href={d.meeting_url} target="_blank" rel="noreferrer" className="mt-1 break-all text-sm font-semibold text-rosa-texto">{d.meeting_url}</a>}</div>
      </div>
      {d.notes && <div className="rounded-xl bg-[#F7F0FB] p-3 text-sm text-[#4B2466]"><b>Nota de {d.company}:</b> {d.notes}</div>}
    </div>
    <ErrorBox>{err}</ErrorBox>
    {d.can_respond && d.status === 'propuesta' && !other && (
      <div className="flex flex-col gap-2">
        <button className="btn" disabled={busy} onClick={() => respond('confirmar')}>Confirmar entrevista</button>
        <button className="btn-sec" disabled={busy} onClick={() => setOther(true)}>No puedo, pedir otro horario</button>
      </div>
    )}
    {d.can_respond && d.status === 'confirmada' && !other && <button className="btn-sec" onClick={() => setOther(true)}>Ya no puedo, pedir otro horario</button>}
    {other && (
      <div className="card flex flex-col gap-3 p-4">
        <Field label="¿Cuándo te acomoda? (opcional)"><textarea className="textarea h-20" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ej.: Puedo de lunes a miércoles después de las 15:00" /></Field>
        <button className="btn" disabled={busy} onClick={() => respond('otro')}>Pedir otro horario</button>
        <button className="py-1 text-sm font-semibold text-tinta-3" onClick={() => setOther(false)}>Volver</button>
      </div>
    )}
    {['propuesta', 'confirmada'].includes(d.status) && (
      <div className="flex flex-col gap-2">
        <span className="text-sm font-semibold">Agregar a mi calendario</span>
        <div className="grid grid-cols-2 gap-2">
          <a href={cal.ics} download="entrevista-vinka.ics" className="btn-sm h-11 border border-linea bg-white">Calendario del teléfono</a>
          <a href={cal.google} target="_blank" rel="noreferrer" className="btn-sm h-11 border border-linea bg-white">Google Calendar</a>
        </div>
      </div>
    )}
    <p className="text-center text-xs text-tinta-3">No necesitas crear una cuenta. Este enlace es personal: no lo compartas.</p>
  </>)
}
