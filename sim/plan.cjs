const { createHash } = require('node:crypto')
const dateAt = (start, i) =>
  new Date(Date.parse(start + 'T12:00:00Z') + 86400000 * i)
    .toISOString()
    .slice(0, 10)
const hash = (s) => createHash('sha256').update(s).digest('hex')
const cargos = [
  'Analista contable',
  'Supervisor de obras',
  'Asistente de logística',
  'Encargado de compras',
  'Coordinador comercial',
]
function profiles(job) {
  return Array.from({ length: job.count }, (_, i) => ({
    name:
      ['Ana', 'José', 'Tomás', 'María', 'Inés'][i % 5] +
      ' SIM Prueba ' +
      job.id +
      '-' +
      i,
    email: 'cv-' + job.id + '-' + i + '@example.com',
    title: job.title,
    years: 1 + ((i * 7 + job.number) % 13),
  }))
}
function cv(p) {
  const { jsPDF } = require('jspdf')
  const doc = new jsPDF()
  doc.setFontSize(11).text('VINKA   /   PERFIL FICTICIO PARA PRUEBAS', 20, 22)
  doc.setFontSize(22).text(p.name, 20, 45)
  doc
    .setFontSize(13)
    .text(
      [
        p.email,
        p.title,
        'Experiencia simulada de ' + p.years + ' años',
        'Control de presupuestos, coordinación de equipos y análisis de datos.',
        p.years > 5
          ? 'Lideró proyectos regionales de mejora continua.'
          : 'Apoyo en inventarios y documentos digitales.',
      ],
      20,
      64,
      { maxWidth: 165, lineHeightFactor: 1.6 },
    )
  return Buffer.from(doc.output('arraybuffer'))
}
function plan(start, seed = 42) {
  if (
    !/^\d{4}-\d\d-\d\d$/.test(start) ||
    dateAt(start, 0) !== start ||
    !Number.isSafeInteger(seed)
  )
    throw Error('Fecha o semilla inválida')
  let counter = 0
  const pick = (n) => parseInt(hash(seed + ':' + counter++).slice(0, 8), 16) % n
  const agents = [],
    jobs = [],
    events = []
  function add(day, actor, type, job, index = 0) {
    if (day > 30) return
    const slot =
      type === 'alta' ? 0 : type === 'proceso' ? 1 : type === 'importar' ? 2 : 3
    events.push({
      day,
      date: dateAt(start, day - 1),
      slot,
      actor,
      type,
      job,
      index,
      key: [day, actor.id, type, (job?.number || 0) * 100 + index].join(':'),
    })
  }
  let first = 1
  for (const [last, companies, advisors, nJobs, nCV] of [
    [7, 3, 3, 8, 62],
    [14, 2, 2, 9, 83],
    [21, 3, 2, 12, 125],
    [30, 4, 3, 16, 160],
  ]) {
    const weekdays = Array.from(
      { length: last - first + 1 },
      (_, i) => first + i,
    ).filter(
      (d) => ![0, 6].includes(new Date(dateAt(start, d - 1)).getUTCDay()),
    )
    for (const [kind, n] of [
      ['empresa', companies],
      ['consultora', advisors],
    ]) {
      for (let k = 0; k < n; k++) {
        const id = 's' + (agents.length + 1),
          day = weekdays[k ? pick(weekdays.length) : 0]
        const actor = {
          id,
          day,
          kind,
          name:
            'SIM ' +
            ['Maule', 'Patagonia', 'Centro', 'Cordillera'][pick(4)] +
            ' ' +
            id,
          device: pick(100),
          edge: agents.length % 4 === 2,
          inactive: k > 0 && pick(6) === 0,
        }
        agents.push(actor)
        add(day, actor, 'alta')
        if (!actor.inactive) add(day + 5, actor, 'retorno')
      }
    }
    let remaining = nCV
    for (let k = 0; k < nJobs; k++) {
      const day = weekdays[pick(weekdays.length)]
      const active = agents.filter((a) => !a.inactive && a.day <= day)
      const actor = active[pick(active.length)]
      const number = jobs.length + 1,
        id = 'p' + number
      const count =
        k === nJobs - 1
          ? remaining
          : Math.max(1, Math.round(remaining / (nJobs - k)) + pick(5) - 2)
      remaining -= count
      const job = {
        number,
        id,
        title: cargos[pick(5)] + ' SIM ' + id,
        count,
        actor: actor.id,
      }
      jobs.push(job)
      add(day, actor, 'proceso', job)
      add(day, actor, 'importar', job)
      if (actor.edge) add(day, actor, 'duplicado', job)
      add(day, actor, 'tablero', job)
      const interviews = Math.min(count, 1 + pick(2))
      for (let i = 0; i < interviews; i++)
        add(day + 1 + i, actor, 'entrevista', job, i)
      add(day + 2, actor, 'informe', job)
      if (pick(3) === 0) add(day + 4, actor, 'contratar', job)
      if (pick(2) === 0) add(day + 6, actor, 'cerrar', job)
    }
    first = last + 1
  }
  return {
    agents,
    jobs,
    events: events.sort((a, b) => a.day - b.day || a.slot - b.slot),
  }
}
module.exports = { plan, profiles, cv, hash, dateAt }
