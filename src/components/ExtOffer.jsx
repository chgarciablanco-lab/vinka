import { useCallback, useEffect, useState } from 'react'
import { supabase, errMsg } from '../lib/supabase'
import { ErrorBox, Sheet } from './ui'
import { OfferLetter } from './OfferLetter'
import { MailPreview, extLink } from './ExtInterview'
import { OfferForm } from '../pages/company/CandidateDetail'

// Carta oferta para un postulante SIN cuenta: la empresa la envía (o la aprueba), la persona la responde desde un enlace.
// Mientras no haya correo propio, el correo es simulado y el enlace se comparte por WhatsApp o copiándolo.
const ESTADO = {
  por_aprobar: ['Por aprobar', 'bg-naranja-palido text-naranja-texto'],
  enviada: ['Esperando respuesta', 'bg-naranja-palido text-naranja-texto'],
  aceptada: ['Aceptada', 'bg-[#EAF6EF] text-[#134A2B]'],
  rechazada: ['No aceptada', 'bg-[#FEF3F2] text-[#912018]'],
  vencida: ['Vencida', 'bg-[#FEF3F2] text-[#912018]'],
  retirada: ['Retirada', 'bg-[#F4EEF2] text-tinta-3'],
}
const clp = (n) => (n ? '$' + Number(n).toLocaleString('es-CL') : '')
const day = (d) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('es-CL', { day: 'numeric', month: 'long' }) : '')
const waPhone = (p) => { const d = String(p || '').replace(/\D/g, ''); return d.length === 9 && d.startsWith('9') ? '56' + d : d.length === 11 && d.startsWith('56') ? d : '' }
const waOffer = (o, name, company) => `Hola ${String(name || '').split(' ')[0]}, te escribo de ${company || 'la empresa'}. Te enviamos una carta oferta para el cargo de ${o.position}. Puedes verla y responderla aquí (no necesitas crear cuenta): ${extLink(o.path)}`

export function ExtOfferCard({ eid, name, phone, company, job, canManage, closed, onHire, onChange }) {
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState('')
  const [form, setForm] = useState(false)
  const [prev, setPrev] = useState(null)
  const [letter, setLetter] = useState(null)
  const [mail, setMail] = useState(null)
  const [copied, setCopied] = useState(false)
  const [old, setOld] = useState(false)
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('ext_offers_for', { p_external: eid })
    if (error) setErr(errMsg(error)); else setRows(data || [])
  }, [eid])
  useEffect(() => { load() }, [load])
  if (rows == null) return null

  const status = (o) => (o.expired ? 'vencida' : o.status)
  const active = rows.find((o) => ['por_aprobar', 'enviada'].includes(o.status))
  const last = active || rows[0]
  const past = rows.filter((o) => o !== last)
  const showMail = async (offerId) => {
    const { data, error } = await supabase.rpc('ext_offers_for', { p_external: eid })
    if (error) return setErr(errMsg(error))
    setRows(data || [])
    const o = (data || []).find((x) => x.id === offerId)
    if (o?.mails?.length) setMail({ o, m: o.mails[0], fresh: true })
  }
  const sent = async (res) => {
    setForm(false); setPrev(null)
    onChange?.(res?.status === 'por_aprobar' ? 'Carta enviada a aprobación' : 'Carta oferta enviada')
    if (res?.status === 'enviada') await showMail(res.id); else load()
  }
  const act = async (rpc, args, msg) => {
    setErr('')
    const { data, error } = await supabase.rpc(rpc, args)
    if (error) return setErr(errMsg(error))
    onChange?.(msg)
    const id = args.p_id
    if (data && (rpc === 'ext_offer_withdraw' || data.status === 'enviada')) await showMail(id); else load()
  }
  const copy = async (o) => { try { await navigator.clipboard.writeText(extLink(o.path)); setCopied(true); setTimeout(() => setCopied(false), 2500) } catch { setErr('No se pudo copiar. Mantén presionado el enlace para copiarlo.') } }

  return (
    <div className="card flex flex-col gap-3 p-4" data-testid="ext-offer">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[15px] font-semibold">Carta oferta</span>
        <span className="rounded-full bg-[#F7F0FB] px-2 py-0.5 text-[11px] font-semibold text-[#6B2E8F]">Sin cuenta en VINKA</span>
      </div>
      <ErrorBox>{err}</ErrorBox>
      {last ? (
        <div className="flex flex-col gap-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col">
              <span className="font-semibold">{last.position}</span>
              <span className="text-sm text-tinta-2">{[last.salary && `${clp(last.salary)} ${last.salary_type === 'bruto' ? 'bruto' : 'líquido'}`, last.expires_on && `responder antes del ${day(last.expires_on)}`].filter(Boolean).join(' · ')}</span>
            </div>
            <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${ESTADO[status(last)][1]}`}>{ESTADO[status(last)][0]}</span>
          </div>
          {last.status === 'por_aprobar' && <span className="text-xs text-tinta-3">{last.sender ? `${last.sender} la preparó. ` : ''}Se enviará cuando un administrador la apruebe.</span>}
          {last.status === 'rechazada' && last.response_note && <div className="rounded-xl bg-[#FEF3F2] p-3 text-sm text-[#912018]">Comentario de {name.split(' ')[0]}: “{last.response_note}”</div>}
          {last.status === 'aceptada' && <div className="rounded-xl bg-[#EAF6EF] p-3 text-sm text-[#134A2B]"><b>¡{name.split(' ')[0]} aceptó la oferta!</b>{last.response_note && <> “{last.response_note}”</>}{!closed && <> Aún no figura como contratado/a: confírmalo cuando se concrete el ingreso.</>}</div>}
          {last.status === 'aceptada' && !closed && canManage && onHire && <HireConfirm name={name} onConfirm={onHire} />}
          {last.status === 'enviada' && !last.expired && canManage && (
            <div className="grid grid-cols-2 gap-2">
              <a href={`https://wa.me/${waPhone(phone)}?text=${encodeURIComponent(waOffer(last, name, company))}`} target="_blank" rel="noreferrer" className="btn-sm h-11 bg-[#1E6B3F] text-white">Enviar por WhatsApp</a>
              <button className="btn-sm h-11 border border-linea bg-white" onClick={() => copy(last)}>{copied ? '✓ Enlace copiado' : 'Copiar enlace'}</button>
            </div>
          )}
          {last.can_approve && (
            <div className="grid grid-cols-2 gap-2">
              <button className="btn-sm h-11 bg-rosa-accion text-white" onClick={() => act('ext_offer_approve', { p_id: last.id, p_approve: true }, 'Carta aprobada y enviada')}>Aprobar y enviar</button>
              <button className="btn-sm h-11 border border-linea bg-white" onClick={() => act('ext_offer_approve', { p_id: last.id, p_approve: false }, 'Carta no aprobada')}>No aprobar</button>
            </div>
          )}
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <button className="py-1 text-sm font-semibold text-rosa-texto" onClick={() => setLetter(last)}>Ver carta</button>
            {last.mails[0] && <button className="py-1 text-sm font-semibold text-rosa-texto" onClick={() => setMail({ o: last, m: last.mails[0] })}>Ver correo (demostración)</button>}
            {canManage && ['enviada', 'por_aprobar', 'rechazada', 'vencida'].includes(last.status) && <button className="py-1 text-sm font-semibold text-rosa-texto" onClick={() => { setPrev(last); setForm(true) }}>Editar y reenviar</button>}
            {canManage && ['enviada', 'por_aprobar'].includes(last.status) && !last.expired && <button className="py-1 text-sm font-semibold text-[#B42318]" onClick={() => act('ext_offer_withdraw', { p_id: last.id }, 'Carta retirada')}>Retirar</button>}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <span className="text-sm text-tinta-2">Envía la carta formal. {name.split(' ')[0]} la ve y la acepta desde un enlace, sin crear cuenta.</span>
          {canManage && !closed && <button className="btn-sm h-11 bg-rosa-accion text-white" onClick={() => { setPrev(null); setForm(true) }}>Enviar carta oferta</button>}
        </div>
      )}
      {past.length > 0 && (
        <div className="flex flex-col gap-1 border-t border-[#F1E7ED] pt-2">
          <button className="self-start text-xs font-semibold text-tinta-3" onClick={() => setOld(!old)}>{old ? 'Ocultar' : 'Ver'} cartas anteriores ({past.length})</button>
          {old && past.map((o) => (
            <div key={o.id} className="flex items-center justify-between gap-2 text-xs text-tinta-2">
              <button className="truncate text-left font-semibold text-rosa-texto" onClick={() => setLetter(o)}>{o.position}{o.salary ? ` · ${clp(o.salary)}` : ''}</button>
              <span>{ESTADO[status(o)][0]}</span>
            </div>
          ))}
        </div>
      )}
      {canManage && !closed && last && ['aceptada', 'retirada'].includes(last.status) && (
        <button className="self-start py-1 text-sm font-semibold text-rosa-texto" onClick={() => { setPrev(null); setForm(true) }}>Enviar una nueva carta</button>
      )}

      <OfferForm open={form} onClose={() => setForm(false)} externalId={eid} job={job} candidateName={name} prev={prev} onSent={sent} />
      <Sheet open={!!letter} onClose={() => setLetter(null)} title="Carta oferta" wide>
        {letter && <OfferLetter offer={{ ...letter, created_at: letter.sent_at || letter.created_at }} company={company ? { display_name: company } : {}} candidate={{ name }} sender={letter.sender || ''} />}
      </Sheet>
      <Sheet open={!!mail} onClose={() => setMail(null)} title="Correo de demostración">
        {mail && <MailPreview mail={mail.m} iv={null} name={name} phone={phone} company={company} fresh={false} />}
      </Sheet>
    </div>
  )
}

// Aceptar la carta no es contratar: alguien autorizado confirma el ingreso (queda en el historial como cambio de etapa)
export function HireConfirm({ name, onConfirm }) {
  const [ask, setAsk] = useState(false)
  const [busy, setBusy] = useState(false)
  const first = String(name || '').split(' ')[0]
  if (!ask) return <button className="btn-sm h-11 bg-[#1E6B3F] text-white" onClick={() => setAsk(true)}>Confirmar contratación</button>
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-[#A9D9BC] bg-white p-3 text-sm">
      <span>¿Confirmas que {first} ingresó o firmó contrato? Pasará a <b>Contratado/a</b> y contará en tus reportes.</span>
      <div className="grid grid-cols-2 gap-2">
        <button className="btn-sm h-10 border border-linea bg-white" onClick={() => setAsk(false)}>Cancelar</button>
        <button className="btn-sm h-10 bg-[#1E6B3F] text-white" disabled={busy} onClick={async () => { setBusy(true); await onConfirm(); setBusy(false); setAsk(false) }}>Sí, confirmar</button>
      </div>
    </div>
  )
}
