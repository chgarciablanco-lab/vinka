const { profiles, dateAt } = require('./plan.cjs')
const { ok, rut } = require('./actions.cjs')

// El cliente administrativo sólo consulta campos del actor y proceso sintéticos.
function reader(admin) {
  return async (table, fields, match) => {
    const rows = await ok(admin.from(table).select(fields).match(match))
    if (!Array.isArray(rows)) throw Error('Lectura incompleta')
    return rows
  }
}
async function reconcile(e, read) {
  const { actor, job, type } = e
  if (['retorno', 'tablero'].includes(type)) return 'retry'
  const one = async (...args) => {
    const rows = await read(...args)
    return rows.length === 1 ? rows[0] : null
  }
  const company = await one('companies', 'id,owner_id,verification_status', {
    rut: rut(actor),
    display_name: actor.name,
    kind: actor.kind,
  })
  if (
    !company?.id ||
    !company.owner_id ||
    company.verification_status !== 'verified'
  )
    return 'pending'
  const company_id = company.id
  if (type === 'alta') {
    const id = company.owner_id
    const advisor = actor.kind === 'consultora'
    if (
      !(await one('profiles', 'id', {
        id,
        role: advisor ? 'advisor' : 'company',
      }))
    )
      return 'pending'
    if (
      advisor &&
      (!(await one('advisors', 'user_id', { user_id: id })) ||
        !(await one('subscriptions', 'company_id', {
          company_id,
          plan_id: 'asesor',
          status: 'active',
        })))
    )
      return 'pending'
    return 'done'
  }
  const j = await one('jobs', 'id,status', { company_id, title: job.title })
  if (!j?.id) return 'pending'
  if (type === 'proceso') return j.status === 'draft' ? 'done' : 'pending'
  if (type === 'cerrar')
    return j.status === 'closed'
      ? 'done'
      : j.status === 'draft'
        ? 'omit'
        : 'pending'
  const expected = profiles(job)
  const target = expected[e.index]
  if (type === 'informe') {
    const a = await one('assessments', 'id', { company_id, title: job.title })
    if (!a?.id) return 'pending'
    const c = await one('assessment_candidates', 'id', {
      assessment_id: a.id,
      email: target.email,
    })
    if (!c?.id) return 'pending'
    return (await one('assessment_reports', 'id', {
      assessment_candidate_id: c.id,
    }))
      ? 'done'
      : 'pending'
  }
  const rows = await read('external_applicants', 'id,email,stage', {
    company_id,
    job_id: j.id,
  })
  if (
    rows.length !== expected.length ||
    !expected.every((p) => rows.some((x) => x.email === p.email))
  )
    return 'pending'
  if (type === 'importar') return 'done'
  const person = rows.find((x) => x.email === target.email)
  if (type === 'contratar' && person.stage === 'contratado') return 'done'
  if (type === 'entrevista' && person.id) {
    const starts_at =
      dateAt(e.date, 1) + 'T' + (13 + (job.number % 7)) + ':00:00Z'
    if (
      await one('external_interviews', 'id', {
        company_id,
        job_id: j.id,
        external_id: person.id,
        starts_at,
      })
    )
      return 'done'
  }
  // No inferir el resultado de la prueba de duplicado por el recuento previo.
  return 'pending'
}
function coverage(events, day, rows) {
  const recorded = new Set(rows.map((r) => r.key))
  return rows.concat(
    events
      .filter((e) => e.day === day && !recorded.has(e.key))
      .map((e) => ({
        key: e.key,
        action: e.type,
        status: 'sin ejecutar',
        error: 'Franja ' + e.slot + ' sin registro',
      })),
  )
}
async function batch(events, day, slot, execute) {
  let failures = 0
  const actors = new Set(),
    jobs = new Set()
  for (const e of events) {
    if (e.day !== day || e.slot > slot) continue
    if (actors.has(e.actor.id) || jobs.has(e.job?.id)) continue
    if (!(await execute(e))) {
      failures++
      if (e.type === 'alta') actors.add(e.actor.id)
      if (['proceso', 'importar'].includes(e.type)) jobs.add(e.job.id)
    }
  }
  return failures
}
module.exports = { reader, reconcile, coverage, batch }
