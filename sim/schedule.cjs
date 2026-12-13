// Cron de Santiago. El disparador identifica la franja incluso si llega tarde.
const { dateAt } = require('./plan.cjs')
const windows = new Map([
  ['30,45 7 * * *', [-1, 450]],
  ['3 8 * * *', [-1, 483]],
  ['15 9 * * *', [-1, 555]],
  ['35 8 * * *', [0, 515]],
  ['5 9 * * *', [0, 545]],
  ['5,35 11 * * *', [1, 665]],
  ['35 14 * * *', [2, 875]],
  ['5 15 * * *', [2, 905]],
  ['5,35 17 * * *', [3, 1025]],
  ['5 19 * * *', [3, 1145]],
])
function local(now) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Santiago',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hourCycle: 'h23',
      hour: '2-digit',
      minute: '2-digit',
    })
      .formatToParts(now)
      .map((x) => [x.type, x.value]),
  )
  return {
    date: [parts.year, parts.month, parts.day].join('-'),
    minute: 60 * Number(parts.hour) + Number(parts.minute),
  }
}
function scheduled(start, cron, now) {
  if (
    !windows.has(cron) ||
    !/^\d{4}-\d\d-\d\d$/.test(start) ||
    dateAt(start, 0) !== start
  )
    throw Error('Calendario inválido')
  const [slot, earliest] = windows.get(cron),
    { date, minute } = local(now)
  const day = slot === -1 ? dateAt(date, -1) : date
  if (day < start || day > dateAt(start, 29)) return null
  if (minute < earliest || minute >= 1350)
    throw Error('Disparo fuera del horario seguro')
  return slot === -1
    ? { mode: 'cierre', date: day }
    : { mode: 'actividad', date: day, slot }
}
function authorize(env, head, mode) {
  const monthly = ['auto', 'actividad', 'cierre'].includes(mode)
  const scheduledRun = env.GITHUB_EVENT_NAME === 'schedule'
  if (
    !/^[a-f0-9]{40}$/.test(head) ||
    head !== env.SIM_COMMIT ||
    (!monthly && mode !== 'ensayo') ||
    (monthly ? env.SIM_MONTH_ENABLED : env.SIM_ENABLED) !== 'AUTORIZADO' ||
    (scheduledRun
      ? mode !== 'auto' || env.GITHUB_REF !== 'refs/heads/main'
      : env.GITHUB_EVENT_NAME !== 'workflow_dispatch' ||
        env.GITHUB_REF !== 'refs/heads/sim/motor-ats' ||
        env.GITHUB_SHA !== head)
  )
    throw Error('Fase, autorización, rama o versión incorrectas')
  return head
}
module.exports = { scheduled, local, windows, authorize }
