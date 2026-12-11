import { useState } from 'react'
import { supabase, errMsg } from '../lib/supabase'
import { ErrorBox } from './ui'
import { extLink, waPhone } from './ExtInterview'
import { useEmailChannel } from '../lib/emailChannel'

// Ficha de un postulante sin cuenta: compartir su página «Tu proceso» (en qué etapa va, sin crear cuenta)
export function ExtStatusCard({ eid, name, phone, company, token, onChange }) {
  const [path, setPath] = useState(token ? '/proceso/' + token : '')
  const [copied, setCopied] = useState(false)
  const [ask, setAsk] = useState(false)
  const [err, setErr] = useState('')
  const { real: mailReal } = useEmailChannel()
  const first = String(name || '').split(' ')[0]
  const link = extLink(path)
  const text = `Hola ${first}, aquí puedes ver en qué va tu postulación${company ? ` en ${company}` : ''}, sin crear cuenta: ${link}`
  const copy = async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2500) } catch { setErr('No se pudo copiar. Mantén presionado el enlace para copiarlo.') } }
  const rotate = async () => {
    setErr('')
    const { data, error } = await supabase.rpc('ext_status_rotate', { p_external: eid })
    if (error) return setErr(errMsg(error))
    setPath(data); setAsk(false); onChange?.('Enlace cambiado: el anterior ya no funciona')
  }
  if (!path) return null
  const wa = waPhone(phone)
  return (
    <div className="card flex flex-col gap-2.5 p-4" data-testid="ext-status">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[15px] font-semibold">Estado del proceso</span>
        <span className="rounded-full bg-[#F7F0FB] px-2 py-0.5 text-[11px] font-semibold text-[#6B2E8F]">Sin cuenta en VINKA</span>
      </div>
      <span className="text-sm text-tinta-2">Comparte este enlace para que {first} vea en qué etapa va, su entrevista y su carta, sin crear cuenta.{mailReal ? ' También va en cada correo.' : ''}</span>
      {!mailReal && <span className="rounded-xl bg-naranja-palido p-3 text-sm text-[#4A2A00]" data-testid="demo-share"><b>Los correos aún no le llegan a {first}</b> (VINKA está en modo demostración). Envíale este enlace por WhatsApp o cópialo para que siga su proceso.</span>}
      <ErrorBox>{err}</ErrorBox>
      <div className={`grid gap-2 ${wa ? 'grid-cols-2' : 'grid-cols-1'}`}>
        {wa && <a href={`https://wa.me/${wa}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" className="btn-sm h-11 bg-[#1E6B3F] text-white">Enviar por WhatsApp</a>}
        <button className="btn-sm h-11 border border-linea bg-white" onClick={copy}>{copied ? '✓ Enlace copiado' : 'Copiar enlace'}</button>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        <a href={link} target="_blank" rel="noreferrer" className="py-1 text-sm font-semibold text-rosa-texto">Ver como {first}</a>
        {!ask && <button className="py-1 text-sm font-semibold text-tinta-3" onClick={() => setAsk(true)}>Cambiar enlace</button>}
      </div>
      {ask && (
        <div className="flex flex-col gap-2 rounded-xl bg-[#FEF3F2] p-3 text-sm text-[#912018]">
          <span>Úsalo solo si el enlace llegó a otra persona. El enlace actual dejará de funcionar y tendrás que enviarle el nuevo a {first}.</span>
          <div className="grid grid-cols-2 gap-2"><button className="btn-sm h-10 border border-linea bg-white text-tinta" onClick={() => setAsk(false)}>Cancelar</button><button className="btn-sm h-10 bg-[#B42318] text-white" onClick={rotate}>Cambiar enlace</button></div>
        </div>
      )}
    </div>
  )
}
