import { useCallback, useEffect, useState } from 'react'
import { supabase, errMsg } from '../lib/supabase'
import { fmtDayLong, fmtDayShort, fmtTime, fromInputLocal, minutes } from '../lib/dates'
import { ErrorBox, Field, Sheet, Svg } from './ui'

// Entrevista con un postulante SIN cuenta: la empresa propone un horario y la persona confirma o pide otro desde
// un enlace personal. Mientras VINKA no tenga correo propio, el correo se SIMULA: se muestra cómo le llegaría y
// el enlace se comparte por WhatsApp o copiándolo.
const ESTADO = {
  propuesta: ['Esperando respuesta', 'bg-naranja-palido text-naranja-texto'],
  confirmada: ['Confirmada', 'bg-[#EAF6EF] text-[#134A2B]'],
  pide_otro: ['Pidió otro horario', 'bg-[#FEF3F2] text-[#912018]'],
  cancelada: ['Cancelada', 'bg-[#F4EEF2] text-tinta-3'],
  realizada: ['Realizada', 'bg-[#F4EEF2] text-tinta-3'],
}
export const extLink = (path) => (path ? window.location.origin + path : '')
const lugar = (iv) => (iv.mode === 'online' ? `Online${iv.meeting_url ? ` · ${iv.meeting_url}` : ''}` : `Presencial · ${[iv.address, iv.comuna].filter(Boolean).join(', ')}`)
// Teléfono chileno a formato internacional para WhatsApp (569XXXXXXXX)
export const waPhone = (p) => { const d = String(p || '').replace(/\D/g, ''); return d.length === 9 && d.startsWith('9') ? '56' + d : d.length === 11 && d.startsWith('56') ? d : '' }

export function waText(iv, name, company) {
  return `Hola ${String(name || '').split(' ')[0]}, te escribo de ${company || 'la empresa'}. Te proponemos una entrevista el ${fmtDayLong(iv.starts_at).toLowerCase()} a las ${fmtTime(iv.starts_at)}. Confirma o pide otro horario aquí (no necesitas crear cuenta): ${extLink(iv.path)}`
}

export function ExtInterviewCard({ eid, name, phone, company, companyId, canManage, closed, onChange }) {
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState('')
  const [form, setForm] = useState(false)
  const [mail, setMail] = useState(null)
  const [cancel, setCancel] = useState(null)
  const [reason, setReason] = useState('')
  const [copied, setCopied] = useState(false)
  const [old, setOld] = useState(false)

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('ext_interviews_for', { p_external: eid })
    if (error) setErr(errMsg(error)); else setRows(data || [])
  }, [eid])
  useEffect(() => { load() }, [load])

  const active = (rows || []).find((r) => ['propuesta', 'confirmada', 'pide_otro'].includes(r.status))
  const past = (rows || []).filter((r) => r !== active)
  const copy = async (iv) => { try { await navigator.clipboard.writeText(extLink(iv.path)); setCopied(true); setTimeout(() => setCopied(false), 2500) } catch { setErr('No se pudo copiar. Mantén presionado el enlace para copiarlo.') } }
  const doCancel = async () => {
    const { data, error } = await supabase.rpc('ext_interview_cancel', { p_id: cancel.id, p_reason: reason })
    if (error) return setErr(errMsg(error))
    setCancel(null); setReason(''); await load(); onChange?.('Entrevista cancelada')
    const { data: list } = await supabase.rpc('ext_interviews_for', { p_external: eid })
    const iv = (list || []).find((r) => r.mails.some((m) => m.id === data)); if (iv) setMail({ iv, m: iv.mails.find((m) => m.id === data) })
  }
  const done = async (res) => {
    setForm(false); await load(); onChange?.(res.replaced ? 'Nuevo horario propuesto' : 'Entrevista propuesta')
    const { data: list } = await supabase.rpc('ext_interviews_for', { p_external: eid })
    const iv = (list || []).find((r) => r.id === res.id); if (iv) setMail({ iv, m: iv.mails[0], fresh: true })
  }
  if (rows == null) return null
  // Proceso terminado (contratado/a o descartado/a) sin entrevistas: no hay nada que proponer
  if (closed && !active && past.length === 0) return null

  return (
    <div className="card flex flex-col gap-3 p-4" data-testid="ext-interview">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[15px] font-semibold">Entrevista</span>
        <span className="rounded-full bg-[#F7F0FB] px-2 py-0.5 text-[11px] font-semibold text-[#6B2E8F]">Sin cuenta en VINKA</span>
      </div>
      <ErrorBox>{err}</ErrorBox>
      {active ? (
        <div className="flex flex-col gap-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col">
              <span className="font-semibold">{fmtDayShort(active.starts_at)} · {fmtTime(active.starts_at)} <span className="font-normal text-tinta-3">({minutes(active.starts_at, active.ends_at)} min)</span></span>
              <span className="text-sm text-tinta-2">{lugar(active)}</span>
            </div>
            <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${ESTADO[active.status][1]}`}>{ESTADO[active.status][0]}</span>
          </div>
          {active.status === 'pide_otro' && <div className="rounded-xl bg-[#FEF3F2] p-3 text-sm text-[#912018]"><b>{name.split(' ')[0]} no puede en ese horario.</b>{active.candidate_note && <> Comentario: “{active.candidate_note}”</>} Propón otro.</div>}
          {active.status === 'propuesta' && <span className="text-xs text-tinta-3">Comparte el enlace con {name.split(' ')[0]} para que confirme o pida otro horario. No necesita crear cuenta.</span>}
          {canManage && active.status !== 'pide_otro' && (
            <div className="grid grid-cols-2 gap-2">
              <a href={`https://wa.me/${waPhone(phone)}?text=${encodeURIComponent(waText(active, name, company))}`} target="_blank" rel="noreferrer" className="btn-sm h-11 bg-[#1E6B3F] text-white">Enviar por WhatsApp</a>
              <button className="btn-sm h-11 border border-linea bg-white" onClick={() => copy(active)}>{copied ? '✓ Enlace copiado' : 'Copiar enlace'}</button>
            </div>
          )}
          {canManage && (
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {active.mails[0] && <button className="py-1 text-sm font-semibold text-rosa-texto" onClick={() => setMail({ iv: active, m: active.mails.find((m) => m.kind === 'ext_interview_proposed') || active.mails[0] })}>Ver correo (demostración)</button>}
              <button className="py-1 text-sm font-semibold text-rosa-texto" onClick={() => setForm(true)}>{active.status === 'pide_otro' ? 'Proponer otro horario' : 'Cambiar horario'}</button>
              <button className="py-1 text-sm font-semibold text-[#B42318]" onClick={() => setCancel(active)}>Cancelar entrevista</button>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <span className="text-sm text-tinta-2">{closed ? 'El proceso de ' + name.split(' ')[0] + ' ya terminó.' : <>Propón un día y hora. {name.split(' ')[0]} lo confirma o pide otro desde un enlace, sin crear cuenta.</>}</span>
          {canManage && !closed && <button className="btn-sm h-11 bg-rosa-accion text-white" onClick={() => setForm(true)}><Svg name="calendar" size={18} className="mr-1.5" />Proponer entrevista</button>}
        </div>
      )}
      {past.length > 0 && (
        <div className="flex flex-col gap-1 border-t border-[#F1E7ED] pt-2">
          <button className="self-start text-xs font-semibold text-tinta-3" onClick={() => setOld(!old)}>{old ? 'Ocultar' : 'Ver'} entrevistas anteriores ({past.length})</button>
          {old && past.map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-2 text-xs text-tinta-2">
              <span>{fmtDayShort(r.starts_at)} · {fmtTime(r.starts_at)}{r.cancel_reason ? ` · ${r.cancel_reason}` : ''}</span>
              <span className="flex items-center gap-2">{r.mails.length > 0 && <button className="font-semibold text-rosa-texto" onClick={() => setMail({ iv: r, m: r.mails[0] })}>Correo</button>}<span>{ESTADO[r.status][0]}</span></span>
            </div>
          ))}
        </div>
      )}

      <Sheet open={form} onClose={() => setForm(false)} title={active ? 'Proponer otro horario' : 'Proponer entrevista'}>
        {form && <ProposeForm eid={eid} companyId={companyId} name={name} replacing={!!active} onDone={done} />}
      </Sheet>
      <Sheet open={!!mail} onClose={() => setMail(null)} title="Correo de demostración">
        {mail && <MailPreview mail={mail.m} iv={mail.iv} name={name} phone={phone} company={company} fresh={mail.fresh} />}
      </Sheet>
      <Sheet open={!!cancel} onClose={() => setCancel(null)} title="Cancelar entrevista">
        {cancel && (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-tinta-2">Se cancelará la entrevista del {fmtDayLong(cancel.starts_at)} a las {fmtTime(cancel.starts_at)}. El enlace de {name.split(' ')[0]} mostrará que fue cancelada.</p>
            <Field label="Motivo (opcional, lo verá la persona)"><input className="input" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej.: Cambió el horario del equipo" /></Field>
            <button className="btn bg-[#B42318]" onClick={doCancel}>Cancelar entrevista</button>
          </div>
        )}
      </Sheet>
    </div>
  )
}

// Dos opciones excluyentes (los Chips del sistema permiten desmarcar, aquí siempre hay una elegida)
function Seg({ legend, value, onChange, options }) {
  return (
    <fieldset className="flex flex-col gap-2"><legend className="label mb-2">{legend}</legend>
      <div className="grid grid-cols-2 gap-2">{options.map(([k, l]) => <button type="button" key={k} aria-pressed={value === k} onClick={() => onChange(k)} className={`chip h-11 justify-center ${value === k ? 'chip-on' : ''}`}>{l}</button>)}</div>
    </fieldset>
  )
}

function ProposeForm({ eid, companyId, name, replacing, onDone }) {
  const [how, setHow] = useState('fecha')
  const [slots, setSlots] = useState(null)
  const [slot, setSlot] = useState('')
  const [f, setF] = useState({ when: '', minutes: 30, mode: 'online', meeting_url: '', address: '', comuna: '', notes: '' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  useEffect(() => {
    // Bloques libres que la empresa ya publicó en su Agenda
    const to = new Date(); to.setMonth(to.getMonth() + 3)
    supabase.rpc('company_agenda', { p_company: companyId, p_from: new Date().toISOString(), p_to: to.toISOString() })
      .then(({ data: rows }) => setSlots((rows || []).filter((r) => r.slot_status === 'open' && !r.interview_id && new Date(r.starts_at) > new Date(Date.now() + 15 * 60000))))
  }, [companyId])
  const submit = async (ev) => {
    ev.preventDefault(); setErr('')
    let p
    if (how === 'bloque') { if (!slot) return setErr('Elige uno de tus horarios.'); p = { slot_id: slot, notes: f.notes } }
    else {
      const start = fromInputLocal(f.when); if (!start) return setErr('Indica el día y la hora.')
      p = { starts_at: new Date(start).toISOString(), minutes: Number(f.minutes), mode: f.mode, meeting_url: f.meeting_url, address: f.address, comuna: f.comuna, notes: f.notes }
    }
    setBusy(true)
    const { data, error } = await supabase.rpc('ext_interview_propose', { p_external: eid, p })
    setBusy(false)
    if (error) return setErr(errMsg(error))
    onDone(data)
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      {replacing && <p className="rounded-xl bg-naranja-palido p-3 text-sm text-[#4A2A00]">El horario anterior se cancelará y {name.split(' ')[0]} recibirá el nuevo.</p>}
      <Seg legend="¿Cómo eliges el horario?" value={how} onChange={setHow} options={[['fecha', 'Día y hora'], ['bloque', 'De mi Agenda']]} />
      {how === 'bloque' ? (
        slots == null ? <span className="text-sm text-tinta-3">Cargando tus horarios…</span>
          : slots.length === 0 ? <p className="text-sm text-tinta-3">No tienes horarios libres publicados. Agrégalos en Agenda o elige «Día y hora».</p>
            : <div className="flex max-h-64 flex-col gap-2 overflow-y-auto">{slots.map((s) => (
              <button type="button" key={s.slot_id} aria-pressed={slot === s.slot_id} onClick={() => setSlot(s.slot_id)} className={`chip h-12 justify-between px-3 text-sm ${slot === s.slot_id ? 'chip-on' : ''}`}>
                <span>{fmtDayShort(s.starts_at)} · {fmtTime(s.starts_at)}</span><span className="text-xs">{s.mode === 'online' ? 'Online' : 'Presencial'}</span>
              </button>))}</div>
      ) : (<>
        <div className="grid grid-cols-[1fr_112px] gap-2">
          <Field label="Día y hora (Chile)"><input className="input" type="datetime-local" required value={f.when} onChange={set('when')} /></Field>
          <Field label="Duración"><select className="input" value={f.minutes} onChange={set('minutes')}>{[20, 30, 45, 60, 90].map((m) => <option key={m} value={m}>{m} min</option>)}</select></Field>
        </div>
        <Seg legend="Modalidad" value={f.mode} onChange={(v) => setF({ ...f, mode: v })} options={[['online', 'Online'], ['presencial', 'Presencial']]} />
        {f.mode === 'online'
          ? <Field label="Enlace de la reunión (opcional)"><input className="input" type="url" maxLength={500} value={f.meeting_url} onChange={set('meeting_url')} placeholder="https://meet.google.com/…" /></Field>
          : <div className="grid grid-cols-[1fr_120px] gap-2">
            <Field label="Dirección"><input className="input" required maxLength={200} value={f.address} onChange={set('address')} /></Field>
            <Field label="Comuna"><input className="input" maxLength={80} value={f.comuna} onChange={set('comuna')} /></Field>
          </div>}
      </>)}
      <Field label="Nota para la persona (opcional)"><input className="input" maxLength={500} value={f.notes} onChange={set('notes')} placeholder="Ej.: Trae tu carnet. Pregunta por Rita en recepción." /></Field>
      <ErrorBox>{err}</ErrorBox>
      <button className="btn" disabled={busy}>{busy ? 'Guardando…' : 'Proponer y generar enlace'}</button>
    </form>
  )
}

export function MailPreview({ mail, iv, name, phone, company, fresh }) {
  const [copied, setCopied] = useState(false)
  const link = mail.link_path ? window.location.origin + mail.link_path : ''
  const copy = async () => { try { await navigator.clipboard.writeText(link); setCopied(true) } catch { /* el enlace queda visible para copiarlo a mano */ } }
  return (
    <div className="flex flex-col gap-3">
      <DeliveryNote status={mail.delivery_status} first={name.split(' ')[0]} hasLink={!!mail.link_path} />
      <div className="flex flex-col gap-1 rounded-xl border border-linea bg-white p-4 text-sm">
        <span className="text-xs text-tinta-suave">Para: {mail.to_name}{mail.to_email ? ` <${mail.to_email}>` : ' (sin correo registrado)'}</span>
        <span className="text-xs text-tinta-suave">Asunto: <b className="text-tinta">{mail.subject}</b></span>
        <p className="mt-2 whitespace-pre-line leading-relaxed">{mail.body}</p>
        {link && <span className="mt-2 break-all rounded-lg bg-rosa-palido px-3 py-2 text-[13px] font-semibold text-rosa-texto">{link}</span>}
      </div>
      {link && fresh !== false && iv && ['propuesta', 'confirmada'].includes(iv.status) && (
        <div className="grid grid-cols-2 gap-2">
          <a href={`https://wa.me/${waPhone(phone)}?text=${encodeURIComponent(waText(iv, name, company))}`} target="_blank" rel="noreferrer" className="btn-sm h-11 bg-[#1E6B3F] text-white">Enviar por WhatsApp</a>
          <button type="button" className="btn-sm h-11 border border-linea bg-white" onClick={copy}>{copied ? '✓ Copiado' : 'Copiar enlace'}</button>
        </div>
      )}
    </div>
  )
}

// Resultado real del despacho de un correo del ATS (lo registra la función de correos en email_outbox)
const DELIVERY = {
  enviado: ['ok', (f) => <><b>Correo enviado a {f}.</b></>],
  demo: ['warn', (f) => <><b>Correo de demostración:</b> se envió al buzón de prueba de VINKA, no a {f}.</>],
  simulado: ['warn', () => <><b>Correo simulado:</b> en este entorno no se envían correos.</>],
  pendiente: ['info', () => <><b>Enviando el correo…</b> Vuelve a abrirlo en unos segundos para ver el resultado.</>],
  enviando: ['info', () => <><b>Enviando el correo…</b> Vuelve a abrirlo en unos segundos para ver el resultado.</>],
  sin_destinatario: ['err', (f) => <><b>No se envió:</b> {f} no tiene correo registrado.</>],
  cuenta_de_prueba: ['warn', () => <><b>No se envió:</b> es una cuenta de prueba.</>],
  sin_configurar: ['err', () => <><b>No se pudo enviar:</b> el correo de VINKA no está configurado.</>],
  error_proveedor: ['err', () => <><b>No se pudo enviar:</b> el servicio de correo rechazó el envío.</>],
}
const TONE = { ok: 'border-[#A9D9BC] bg-[#EAF6EF] text-[#134A2B]', warn: 'border-[#F5C892] bg-naranja-palido text-[#4A2A00]', info: 'border-linea bg-[#FAF7F9] text-tinta-2', err: 'border-[#F4C7C3] bg-[#FEF3F2] text-[#912018]' }
export function DeliveryNote({ status, first, hasLink }) {
  const [tone, text] = DELIVERY[status] || DELIVERY.pendiente
  return (
    <div className={`rounded-xl border p-3 text-sm ${TONE[tone]}`} data-testid="delivery-note" data-status={status || 'pendiente'}>
      {text(first)}{tone !== 'ok' && hasLink ? ' Para asegurarte de que le llegue, compártele el enlace por WhatsApp o cópialo.' : ''}
    </div>
  )
}
