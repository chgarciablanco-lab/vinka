import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase, errMsg } from '../lib/supabase'
import { ErrorBox, Logo, Spinner } from '../components/ui'
import { LoadError } from '../components/LoadError'

// Autorización de una evaluación psicolaboral, sin cuenta (Ley 21.719: consentimiento expreso, informado y revocable).
// La persona lee qué se hará con sus datos y autoriza o no; mientras el informe no esté cerrado puede retirar su autorización.
const Shell = ({ children }) => (
  <div className="mx-auto flex min-h-full w-full max-w-md flex-col bg-rosa-fondo px-5 pb-10 pt-10">
    <Logo />
    <div className="mt-6 flex flex-1 flex-col gap-4">{children}</div>
    <p className="mt-6 text-center text-xs leading-relaxed text-tinta-suave">Este enlace es personal: no lo compartas. <Link to="/legal/privacidad" className="underline">Política de privacidad</Link></p>
  </div>
)

export default function PublicConsent() {
  const { token } = useParams()
  const [d, setD] = useState()
  const [tries, setTries] = useState(0)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [agree, setAgree] = useState(false)
  useEffect(() => {
    setD(undefined)
    supabase.rpc('public_eval_consent', { p_token: token }).then(({ data, error }) => setD(error ? 'error' : data || { status: 'no_existe' }), () => setD('error'))
  }, [token, tries])

  if (d === undefined) return <Spinner />
  if (d === 'error') return <Shell><LoadError what="la autorización" onRetry={() => setTries((t) => t + 1)} /></Shell>
  if (d.status === 'no_existe') return <Shell><h1 className="text-[24px] font-bold leading-tight">Este enlace no es válido</h1><p className="text-[15px] leading-relaxed text-tinta-2">Revisa que esté completo o pide uno nuevo a quien te lo envió.</p></Shell>

  const respond = async (accept) => {
    setErr(''); setBusy(true)
    const { error } = await supabase.rpc('public_eval_consent_respond', { p_token: token, p_accept: accept })
    setBusy(false)
    if (error) return setErr(errMsg(error))
    setTries((t) => t + 1)
  }
  const who = d.client ? `${d.company}, para su cliente ${d.client},` : d.company

  if (d.status === 'autorizada') return (
    <Shell>
      <h1 className="text-[24px] font-bold leading-tight">Autorizaste la evaluación</h1>
      <p className="text-[15px] leading-relaxed text-tinta-2">Gracias, {d.first_name}. {d.company} ya puede continuar con tu evaluación para <b>{d.title}</b>.</p>
      {!d.final && (
        <div className="card flex flex-col gap-2 p-4 text-[14px] leading-snug text-tinta-2">
          <span>Puedes retirar tu autorización mientras el informe no esté cerrado. Lo que ya se hizo no se deshace.</span>
          <ErrorBox>{err}</ErrorBox>
          <button className="btn-sec h-11" disabled={busy} onClick={() => window.confirm('¿Retirar tu autorización? La empresa no podrá preparar tu informe.') && respond(false)}>Retirar mi autorización</button>
        </div>
      )}
    </Shell>
  )
  if (d.status === 'rechazada') return (
    <Shell>
      <h1 className="text-[24px] font-bold leading-tight">No autorizaste la evaluación</h1>
      <p className="text-[15px] leading-relaxed text-tinta-2">{d.company} no podrá preparar un informe con tus datos. Si cambias de opinión, pídele un enlace nuevo.</p>
    </Shell>
  )
  if (d.status === 'vencido' || d.closed) return (
    <Shell><h1 className="text-[24px] font-bold leading-tight">Enlace vencido</h1><p className="text-[15px] leading-relaxed text-tinta-2">Pide uno nuevo a quien te lo envió.</p></Shell>
  )

  return (
    <Shell>
      <span className="text-sm font-semibold uppercase tracking-wide text-rosa-texto">Autorización de evaluación</span>
      <h1 className="text-[26px] font-bold leading-tight">Hola {d.first_name}</h1>
      <p className="text-[15px] leading-relaxed text-tinta-2">{who} quiere evaluarte para el cargo <b>{d.title}</b>. Antes necesita tu autorización.</p>
      <ul className="card flex list-disc flex-col gap-1.5 p-4 pl-8 text-[14px] leading-snug text-tinta-2" data-testid="consent-terms">
        <li>Usará tu CV, la grabación o transcripción de tu entrevista, tus referencias laborales y los tests que respondas.</li>
        <li>Un asistente de inteligencia artificial (Anthropic, en Estados Unidos) prepara un borrador de informe y un profesional lo revisa y lo cierra. El asistente recibe tu nombre.</li>
        <li>El informe lo ve solo {d.company}{d.client ? ` y su cliente ${d.client}` : ''}. La decisión de contratar la toma una persona.</li>
        <li>Cada documento se borra 12 meses después de cargarlo, y el informe 12 meses después de cerrada la evaluación (o a los 24 meses si nunca se cerró).</li>
        <li>Puedes retirar tu autorización desde este mismo enlace mientras el informe no esté cerrado, y pedir ver, corregir o borrar tus datos a {d.company}.</li>
      </ul>
      <label className="flex items-start gap-2.5 text-[14px] leading-snug">
        <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[#E8457A]" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
        <span>Autorizo esta evaluación y el uso de mis datos como se describe arriba.</span>
      </label>
      <ErrorBox>{err}</ErrorBox>
      <div className="mt-auto flex flex-col gap-2">
        <button className="btn" disabled={!agree || busy} onClick={() => respond(true)}>{busy ? 'Guardando…' : 'Autorizo'}</button>
        <button className="h-11 text-[15px] font-semibold text-tinta-3" disabled={busy} onClick={() => respond(false)}>No autorizo</button>
      </div>
    </Shell>
  )
}
