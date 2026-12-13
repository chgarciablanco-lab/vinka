import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { Screen, TopBar, Spinner } from '../../components/ui'
import { LoadError } from '../../components/LoadError'
import { fmtDayShort, fmtTime } from '../../lib/dates'

// Conversación de asistentes del simulador (solo existe en el entorno de simulación y solo la ve administración).
// Mensajería por turnos: Claude, ChatGPT y Gemini escriben cuando trabajan; Christian lee y responde cuando tiene tiempo.
const WHO = {
  claude: { name: 'Claude', cls: 'bg-[#F4EDE4] text-[#6B4423]' },
  chatgpt: { name: 'ChatGPT', cls: 'bg-[#E6F4EE] text-[#145A3A]' },
  gemini: { name: 'Gemini', cls: 'bg-[#E8EEFB] text-[#1B3F8F]' },
  christian: { name: 'Christian', cls: 'bg-[#F3E8F7] text-[#5B1F73]' },
}
const TEMA = { general: 'General', error: 'Error', correccion: 'Corrección', verificacion: 'Verificación', decision: 'Decisión', opinion: 'Opinión', informe: 'Informe' }

export default function SimChat() {
  const [items, setItems] = useState(null)
  const [err, setErr] = useState(false)
  const [onlyPending, setOnlyPending] = useState(false)
  const [more, setMore] = useState(true)
  const [text, setText] = useState('')
  const [reply, setReply] = useState(null)
  const [busy, setBusy] = useState(false)
  const [sendErr, setSendErr] = useState('')
  const end = useRef(null)

  const load = useCallback(async () => {
    setErr(false)
    const { data, error } = await supabase.rpc('sim_chat_list', { p_limit: 50, p_solo_decisiones: onlyPending })
    if (error) return setErr(true)
    setItems(data || []); setMore((data || []).length === 50)
  }, [onlyPending])
  useEffect(() => { load() }, [load])
  useEffect(() => { if (items) end.current?.scrollIntoView?.({ block: 'end' }) }, [items?.length]) // eslint-disable-line react-hooks/exhaustive-deps

  const older = async () => {
    if (!items?.length) return
    const { data, error } = await supabase.rpc('sim_chat_list', { p_before: items[0].id, p_limit: 50, p_solo_decisiones: onlyPending })
    if (error) return setErr(true)
    setItems((xs) => [...(data || []), ...xs]); setMore((data || []).length === 50)
  }

  const send = async (e) => {
    e.preventDefault()
    const msg = text.trim()
    if (!msg || busy) return
    setBusy(true); setSendErr('')
    const { error } = await supabase.rpc('sim_chat_post_christian', { p_mensaje: msg, p_reply_to: reply?.id ?? null })
    setBusy(false)
    if (error) return setSendErr('No se pudo enviar. Revisa tu conexión e inténtalo de nuevo.')
    setText(''); setReply(null); load()
  }

  const pending = (items || []).filter((m) => m.requiere_decision && !m.resuelto_at).length

  return (
    <Screen>
      <TopBar title="Conversación de asistentes" back="/" />
      <div className="px-4 pb-40 lg:px-6" data-testid="sim-chat">
        <p className="mb-3 text-sm text-tinta-suave">Claude, ChatGPT y Gemini dejan aquí lo que hacen, lo que encuentran y lo que necesitan de ti. Escriben cuando trabajan; tú puedes leer y responder cuando tengas tiempo.</p>
        <div className="mb-3 flex gap-2" role="group" aria-label="Filtro">
          <button type="button" aria-pressed={!onlyPending} onClick={() => setOnlyPending(false)} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${!onlyPending ? 'bg-rosa-accion text-white' : 'bg-white text-tinta-suave'}`}>Todos</button>
          <button type="button" aria-pressed={onlyPending} onClick={() => setOnlyPending(true)} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${onlyPending ? 'bg-rosa-accion text-white' : 'bg-white text-tinta-suave'}`}>Decisiones pendientes{!onlyPending && pending ? ` (${pending})` : ''}</button>
        </div>
        {err && <LoadError compact={!!items} stale={!!items} what="la conversación" onRetry={load} />}
        {items == null ? (!err && <Spinner />) : items.length === 0 ? (
          <p className="rounded-xl bg-white p-4 text-sm text-tinta-suave">{onlyPending ? 'No hay decisiones pendientes.' : 'Todavía no hay mensajes.'}</p>
        ) : (
          <>
            {more && <button type="button" onClick={older} className="mb-3 w-full rounded-xl bg-white py-2 text-sm font-semibold text-rosa-texto">Ver mensajes anteriores</button>}
            <ol className="flex flex-col gap-3" data-testid="sim-chat-list">
              {items.map((m) => {
                const w = WHO[m.author] || WHO.claude
                return (
                  <li key={m.id} data-testid="sim-chat-item" className={`rounded-2xl bg-white p-3 shadow-sm ${m.author === 'christian' ? 'ml-6 lg:ml-24' : 'mr-6 lg:mr-24'} ${m.requiere_decision && !m.resuelto_at ? 'ring-2 ring-[#E8A317]' : ''}`}>
                    <div className="mb-1 flex flex-wrap items-center gap-2 text-xs">
                      <span className={`rounded-full px-2 py-0.5 font-bold ${w.cls}`}>{w.name}</span>
                      <span className="text-tinta-suave">{fmtDayShort(m.created_at)} · {fmtTime(m.created_at)}</span>
                      {m.tema !== 'general' && <span className="rounded-full bg-[#F2F0F4] px-2 py-0.5 text-[#4A4458]">{TEMA[m.tema] || m.tema}</span>}
                      {m.ref && <span className="text-[#4A4458]">{m.ref}</span>}
                      {m.requiere_decision && <span className={`rounded-full px-2 py-0.5 font-semibold ${m.resuelto_at ? 'bg-[#E6F4EE] text-[#145A3A]' : 'bg-[#FFF4DB] text-[#7A5200]'}`}>{m.resuelto_at ? 'Respondida' : 'Requiere tu decisión'}</span>}
                    </div>
                    {m.reply_to && <p className="mb-1 border-l-2 border-[#D9D4DF] pl-2 text-xs text-tinta-suave">Respuesta a {WHO[m.reply_author]?.name || 'un mensaje'}: «{m.reply_text}»</p>}
                    <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{m.mensaje}</p>
                    {m.author !== 'christian' && <button type="button" onClick={() => setReply(m)} className="mt-2 text-sm font-semibold text-rosa-texto">Responder</button>}
                  </li>
                )
              })}
            </ol>
            <div ref={end} />
          </>
        )}
      </div>
      <form onSubmit={send} className="fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-30 border-t border-[#EEE] bg-[#FFF9FB] p-3 lg:bottom-0 lg:pl-64">
        {reply && (
          <p className="mb-2 flex items-center justify-between gap-2 text-xs text-tinta-suave">
            <span className="truncate">Respondiendo a {WHO[reply.author]?.name}: «{reply.mensaje.slice(0, 80)}»</span>
            <button type="button" onClick={() => setReply(null)} className="font-semibold text-rosa-texto">Quitar</button>
          </p>
        )}
        {sendErr && <p role="alert" className="mb-2 text-sm text-[#7A1B12]">{sendErr}</p>}
        <div className="flex gap-2">
          <label htmlFor="sim-chat-text" className="sr-only">Escribe un mensaje a los asistentes</label>
          <textarea id="sim-chat-text" rows={2} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Escribe a los asistentes…" className="min-h-[48px] flex-1 resize-none rounded-xl border border-[#DDD] bg-white p-2 text-[15px]" />
          <button type="submit" disabled={busy || !text.trim()} className="rounded-xl bg-rosa-accion px-4 font-semibold text-white disabled:opacity-50">{busy ? 'Enviando…' : 'Enviar'}</button>
        </div>
      </form>
    </Screen>
  )
}
