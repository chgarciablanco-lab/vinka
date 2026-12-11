import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { supabase, errMsg } from '../lib/supabase'
import { ErrorBox, Field, Spinner, Svg } from '../components/ui'
import { OfferLetter } from '../components/OfferLetter'
import { downloadOfferPdf } from '../lib/offerPdf'
import { StatusLink } from '../components/StatusLink'
import { LoadError } from '../components/LoadError'

const fmt = (d) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '')

// Carta oferta para un postulante SIN cuenta: la ve, la descarga y la responde desde su enlace personal.
export default function PublicOffer() {
  const { token } = useParams()
  const [d, setD] = useState()
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [no, setNo] = useState(false)
  const [note, setNote] = useState('')
  const [pdfBusy, setPdfBusy] = useState(false)
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('public_ext_offer', { p_token: token })
    if (error) setD('error'); else setD(data || null)
  }, [token])
  useEffect(() => { load() }, [load])
  useEffect(() => { if (d?.company) document.title = `Carta oferta · ${d.company.display_name} · VINKA` }, [d])

  const respond = async (accept) => {
    setErr(''); setBusy(true)
    const { error } = await supabase.rpc('public_ext_offer_respond', { p_token: token, p_accept: accept, p_note: note.trim() })
    setBusy(false)
    if (error) return setErr(errMsg(error))
    setNo(false); load()
  }
  const pdf = async () => {
    setErr(''); setPdfBusy(true)
    try { await downloadOfferPdf(d) } catch { setErr('No pudimos generar el PDF. Inténtalo de nuevo.') }
    setPdfBusy(false)
  }

  if (d === undefined) return <Spinner />
  if (d === 'error') return (
    <div className="mx-auto flex min-h-full w-full max-w-md flex-col gap-4 bg-[#FAF7F9] px-5 pb-10 pt-8">
      <span className="font-display text-[20px] font-bold tracking-wide">VINKA</span>
      <LoadError what="tu carta oferta" onRetry={() => { setD(undefined); load() }} />
    </div>
  )
  if (!d) return (
    <div className="mx-auto flex min-h-full w-full max-w-md flex-col gap-4 bg-[#FAF7F9] px-5 pb-10 pt-8">
      <span className="font-display text-[20px] font-bold tracking-wide">VINKA</span>
      <div className="card flex flex-col gap-2 p-5">
        <h1 className="text-[19px] font-bold">Este enlace no es válido</h1>
        <p className="text-sm text-tinta-2">Revisa que esté completo. Si esperabas una carta oferta, escríbele a la empresa para que te envíe un enlace nuevo.</p>
      </div>
    </div>
  )
  const o = d.offer
  const co = d.company.display_name
  const first = String(d.candidate?.name || '').split(' ')[0]
  const box = {
    aceptada: ['border-[#A9D9BC] bg-[#EAF6EF] text-[#134A2B]', <><b>¡Aceptaste esta oferta!</b> {co} ya lo sabe y se pondrá en contacto contigo para los próximos pasos.</>],
    rechazada: ['border-linea bg-white text-tinta-2', <>No aceptaste esta oferta. {co} ya lo sabe.{o.response_note && <> Tu comentario: “{o.response_note}”</>}</>],
    vencida: ['border-[#F4C7C3] bg-[#FEF3F2] text-[#912018]', <>Esta oferta venció{o.expires_on ? ` el ${fmt(o.expires_on)}` : ''} sin respuesta. Si sigues interesado/a, contáctate con {co}.</>],
    retirada: ['border-linea bg-white text-tinta-2', <>{co} retiró esta oferta. Si tienes dudas, contáctate con la empresa.</>],
  }[o.status]

  return (
    <div className="mx-auto flex min-h-full w-full max-w-5xl flex-col gap-4 bg-[#F6F1F4] px-4 pb-10 pt-6 print:bg-white lg:px-8">
      <div className="flex flex-col gap-1 print:hidden">
        <span className="font-display text-[20px] font-bold tracking-wide">VINKA</span>
        <h1 className="font-display text-[22px] font-bold leading-tight">Hola {first}, {co} te envió una carta oferta</h1>
      </div>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start print:block">
        <div className="min-w-0 flex-1"><OfferLetter offer={o} company={d.company} candidate={d.candidate} sender={d.sender || ''} /></div>
        <aside className="flex flex-col gap-3 lg:sticky lg:top-4 lg:w-80 print:hidden">
          {box && <div className={`rounded-2xl border p-4 text-sm leading-relaxed ${box[0]}`}>{box[1]}</div>}
          <ErrorBox>{err}</ErrorBox>
          {d.can_respond && !no && (
            <div className="card flex flex-col gap-2 p-4">
              <span className="text-sm text-tinta-2">{o.expires_on ? <>Responde antes del <b>{fmt(o.expires_on)}</b>.</> : 'Revisa las condiciones y responde cuando estés listo/a.'}</span>
              <button className="btn" disabled={busy} onClick={() => respond(true)}>Aceptar oferta</button>
              <button className="btn-sec" disabled={busy} onClick={() => setNo(true)}>No aceptar</button>
            </div>
          )}
          {no && (
            <div className="card flex flex-col gap-3 p-4">
              <Field label="¿Quieres contarle algo a la empresa? (opcional)"><textarea className="textarea h-20" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ej.: Acepté otra oferta, ¡gracias por la oportunidad!" /></Field>
              <button className="btn bg-[#B42318]" disabled={busy} onClick={() => respond(false)}>Confirmar que no acepto</button>
              <button className="py-1 text-sm font-semibold text-tinta-3" onClick={() => setNo(false)}>Volver</button>
            </div>
          )}
          <button className="btn-sm h-11 border border-linea bg-white disabled:opacity-50" disabled={pdfBusy} onClick={pdf}><Svg name="download" size={18} className="mr-1.5" />{pdfBusy ? 'Generando…' : 'Descargar PDF'}</button>
          <StatusLink kind="oferta" token={token} className="rounded-2xl border border-linea bg-white" />
          <p className="text-xs leading-relaxed text-tinta-3">No necesitas crear una cuenta. Una oferta real nunca te pide dinero: si te piden pagar algo, no lo hagas y avísanos. Este enlace es personal.</p>
        </aside>
      </div>
    </div>
  )
}
