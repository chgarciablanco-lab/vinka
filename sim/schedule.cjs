// Cron en UTC (GitHub no registró los horarios con «timezone»). Equivalen a la hora de Chile en verano (UTC−3, diciembre–marzo):
// 07:30/07:45, 08:03 y 09:15 informe; 08:35/09:05 franja 0; 11:05/11:35 franja 1; 14:35/15:05 franja 2; 17:05/17:35/19:05 franja 3.
// El horario seguro («earliest») se mide en hora de Chile. Con UTC−4 (abril en adelante) habría que sumar 1 h a los cron.
const { dateAt } = require('./plan.cjs')
const windows = new Map([
  ['30,45 10 * * *', [-1, 450]],
  ['3 11 * * *', [-1, 483]],
  ['15 12 * * *', [-1, 555]],
  ['35 11 * * *', [0, 515]],
  ['5 12 * * *', [0, 545]],
  ['5,35 14 * * *', [1, 665]],
  ['35 17 * * *', [2, 875]],
  ['5 18 * * *', [2, 905]],
  ['5,35 20 * * *', [3, 1025]],
  ['5 22 * * *', [3, 1145]],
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
// Programada: schedule de GitHub o partida desde la base (workflow_dispatch marcado por el flujo con SIM_PROGRAMADO=1)
function programado(env) {
  return (
    env.GITHUB_EVENT_NAME === 'schedule' ||
    (env.GITHUB_EVENT_NAME === 'workflow_dispatch' && env.SIM_PROGRAMADO === '1')
  )
}
function authorize(env, head, mode) {
  const monthly = ['auto', 'actividad', 'cierre'].includes(mode)
  const scheduledRun = programado(env)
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
module.exports = { scheduled, local, windows, authorize, programado }
