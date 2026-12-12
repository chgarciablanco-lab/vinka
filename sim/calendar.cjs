// Called by a future scheduler. Pure decision function, no timer installed.
const { dateAt } = require('./plan.cjs')
function due(start, instant) {
  const values = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Santiago',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hourCycle: 'h23',
      hour: '2-digit',
      minute: '2-digit',
    })
      .formatToParts(instant)
      .map((x) => [x.type, x.value]),
  )
  const date = [values.year, values.month, values.day].join('-')
  const minutes = Number(values.hour) * 60 + Number(values.minute)
  if (
    date > start &&
    date <= dateAt(start, 30) &&
    minutes >= 465 &&
    minutes < 510
  )
    return { mode: 'cierre', date: dateAt(date, -1) }
  if (date < start || date > dateAt(start, 29)) return null
  const slot = [510, 660, 870, 1020].findIndex(
    (t) => minutes >= t && minutes < t + 90,
  )
  return slot < 0 ? null : { mode: 'actividad', slot, date }
}
module.exports = { due }
