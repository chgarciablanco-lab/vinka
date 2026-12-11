// Fechas y horas siempre en hora de Chile (America/Santiago), sin importar la zona del navegador.
// Antes se usaba la zona del dispositivo: un computador en otra zona veía la entrevista a otra hora que el mensaje del servidor.
export const TZ = 'America/Santiago'
export const pad = (n) => String(n).padStart(2, '0')
const PARTS = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
const parts = (d) => Object.fromEntries(PARTS.formatToParts(new Date(d)).filter((x) => x.type !== 'literal').map((x) => [x.type, x.value]))
/** Diferencia en ms entre la hora de Chile y UTC en ese instante */
const offsetAt = (ms) => { const p = parts(ms); return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - ms }
export const ymd = (d) => { const p = parts(d); return `${p.year}-${p.month}-${p.day}` }
export const hm = (d) => { const p = parts(d); return `${pad(+p.hour % 24)}:${p.minute}` }
export const dayNum = (d) => Number(parts(d).day)
/** Día 'YYYY-MM-DD' + hora 'HH:MM' en hora de Chile → instante real */
export const atLocal = (day, time) => {
  const [y, m, d] = day.split('-').map(Number); const [h, mi] = time.split(':').map(Number)
  const guess = Date.UTC(y, m - 1, d, h, mi)
  let t = guess - offsetAt(guess)
  const o2 = offsetAt(t); if (guess - o2 !== t) t = guess - o2
  return new Date(t)
}
/** Valor para un <input type="datetime-local"> en hora de Chile, y su vuelta */
export const toInputLocal = (d) => `${ymd(d)}T${hm(d)}`
export const fromInputLocal = (v) => (v ? atLocal(v.slice(0, 10), v.slice(11, 16)) : null)
/** true si el dispositivo no está en hora de Chile (para avisar en pantallas de agenda) */
// Se compara solo el desfase, redondeado a minutos (la zona del dispositivo se mide en minutos): Punta Arenas o cualquier
// zona con la misma hora que Santiago ese día no se marca como «hora distinta».
export const offsetMinutesAt = (ms) => Math.round(offsetAt(ms) / 60000)
export const outsideChile = (now = Date.now()) => { try { return offsetMinutesAt(now) !== -new Date(now).getTimezoneOffset() } catch { return false } }
/** Día civil de Chile en que se renuevan los cupos mensuales: el 1 del mes siguiente según la hora de Chile (no la del dispositivo) */
export const nextMonthStart = (now = Date.now()) => {
  const [y, m] = ymd(now).split('-').map(Number)
  const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1
  return atLocal(`${ny}-${pad(nm)}-01`, '12:00')
}
/** Fecha larga en hora de Chile («1 de enero de 2027»), sin depender de la zona del dispositivo */
export const fmtDateCl = (d, opts = { day: 'numeric', month: 'long', year: 'numeric' }) => new Date(typeof d === 'string' && d.length === 10 ? d + 'T12:00:00Z' : d).toLocaleDateString('es-CL', { timeZone: TZ, ...opts })
export const fmtTime = (d) => new Date(d).toLocaleTimeString('es-CL', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
export const fmtDayLong = (d) => {
  const s = new Date(d).toLocaleDateString('es-CL', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' })
  return s.charAt(0).toUpperCase() + s.slice(1)
}
export const fmtDayShort = (d) => new Date(typeof d === 'string' && d.length === 10 ? d + 'T12:00:00-04:00' : d).toLocaleDateString('es-CL', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' })

/** Toda la app formatea en hora de Chile salvo que se pida otra zona (cubre los toLocale* repartidos en las pantallas) */
export function installChileTime() {
  if (Date.prototype.__vinkaTz) return
  for (const k of ['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString']) {
    const orig = Date.prototype[k]
    Date.prototype[k] = function (loc, opts) { return orig.call(this, loc, { timeZone: TZ, ...(opts || {}) }) }
  }
  Object.defineProperty(Date.prototype, '__vinkaTz', { value: true })
}
export const minutes = (a, b) => Math.round((new Date(b) - new Date(a)) / 60000)
export const isToday = (d) => ymd(d) === ymd(new Date())

const icsDate = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
const esc = (s) => String(s || '').replace(/[\\;,]/g, (m) => '\\' + m).replace(/\n/g, '\\n')

// uid: identificador ESTABLE del proceso de entrevista (no cambia entre descargas ni al reprogramar), así el calendario
// actualiza la misma cita en vez de duplicarla; SEQUENCE crece en cada descarga para que la versión nueva reemplace a la anterior.
export function calendarLinks({ title, start, end, location, details, uid }) {
  const id = uid ? String(uid).replace(/[^A-Za-z0-9-]/g, '') : `${icsDate(start)}-${Math.random().toString(36).slice(2)}`
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//VINKA//Entrevistas//ES', 'BEGIN:VEVENT',
    `UID:${id}@vinka`, `SEQUENCE:${Math.floor(Date.now() / 1000) % 2147483647}`, `DTSTAMP:${icsDate(new Date())}`,
    `DTSTART:${icsDate(start)}`, `DTEND:${icsDate(end)}`, `SUMMARY:${esc(title)}`, `LOCATION:${esc(location)}`, `DESCRIPTION:${esc(details)}`,
    'BEGIN:VALARM', 'TRIGGER:-PT30M', 'ACTION:DISPLAY', 'DESCRIPTION:Entrevista VINKA', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n')
  const google = 'https://calendar.google.com/calendar/render?action=TEMPLATE' +
    `&text=${encodeURIComponent(title)}&dates=${icsDate(start)}/${icsDate(end)}` +
    `&details=${encodeURIComponent(details || '')}&location=${encodeURIComponent(location || '')}`
  return { ics: 'data:text/calendar;charset=utf-8,' + encodeURIComponent(ics), google, raw: ics }
}
