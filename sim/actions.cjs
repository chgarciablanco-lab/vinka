const { createClient } = require('@supabase/supabase-js')
const { createHmac, randomUUID } = require('node:crypto')
const { cv, profiles, dateAt } = require('./plan.cjs')
const ref = 'invhedpvxkjdykyobgon',
  db = 'https://' + ref + '.supabase.co',
  web = 'https://vinka-web-ecru.vercel.app'
const client = (key) =>
  createClient(db, key, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: {
      fetch: (u, o) => {
        if (new URL(u).origin !== db) throw Error('destino')
        return fetch(u, {
          ...o,
          redirect: 'error',
          signal: AbortSignal.timeout(25000),
        })
      },
    },
  })
async function ok(p) {
  const { data, error } = await p
  if (error)
    throw Error(
      'Vinka ' + String(error.code || error.status || 'API').slice(0, 12),
    )
  return data
}
const rpc = (c, n, p) => ok(c.rpc(n, p))
function creds(actor) {
  const email = 'sim-' + actor.id + '@example.com'
  return {
    email,
    password:
      'V1!' +
      createHmac('sha256', process.env.SIM_PASSWORD_SEED)
        .update(email)
        .digest('hex')
        .slice(0, 28),
  }
}
function rut(actor) {
  const body = String(99000000 + Number(actor.id.slice(1)))
  const sum = [...body]
    .reverse()
    .reduce((s, v, i) => s + Number(v) * (2 + (i % 6)), 0)
  return body + '-' + '0123456789K'[(11 - (sum % 11)) % 11]
}
async function signup(admin, actor) {
  const { user } = await ok(
    admin.auth.admin.createUser({
      ...creds(actor),
      email_confirm: true,
      user_metadata: {
        role: 'company',
        first_name: 'SIM Prueba',
        last_name: actor.id,
        terms_accepted: true,
        terms_version: '2.0',
      },
    }),
  )
  // Only fixtures use service privileges. All business actions run as the actor.
  const company = await ok(
    admin
      .from('companies')
      .insert({
        owner_id: user.id,
        legal_name: actor.name,
        display_name: actor.name,
        rut: rut(actor),
        kind: actor.kind,
        verification_status: 'verified',
        region: 'Maule',
        comuna: 'Talca',
      })
      .select('id')
      .single(),
  )
  if (actor.kind === 'consultora') {
    await ok(
      admin
        .from('subscriptions')
        .update({
          plan_id: 'asesor',
          status: 'active',
          trial_ends_at: null,
          current_period_end: null,
        })
        .eq('company_id', company.id)
        .select('company_id')
        .single(),
    )
    await ok(
      admin
        .from('profiles')
        .update({ role: 'advisor' })
        .eq('id', user.id)
        .select('id')
        .single(),
    )
    await ok(
      admin.from('advisors').insert({
        user_id: user.id,
        terms_accepted_at: new Date().toISOString(),
      }),
    )
  }
}
async function report(c, company, job) {
  const p = profiles(job)[0]
  const id = await rpc(c, 'eval_create', {
    p_company: company,
    p_title: job.title,
    p_client: 'SIM',
    p_profile: 'Gestión de proyectos y coordinación de equipos',
    p_job: null,
  })
  const candidate = await rpc(c, 'eval_add_candidate', {
    p_eval: id,
    p_name: p.name,
    p_email: p.email,
  })
  await rpc(c, 'eval_set_consent', {
    p_cand: candidate,
    p_note: 'Ensayo con identidad y documentos completamente ficticios.',
  })
  const bytes = cv(p),
    path = id + '/' + randomUUID() + '-cv.pdf'
  await ok(
    c.storage
      .from('evaluaciones')
      .upload(path, bytes, { contentType: 'application/pdf' }),
  )
  await rpc(c, 'eval_add_file', {
    p_eval: id,
    p_cand: candidate,
    p_kind: 'cv',
    p_name: 'cv.pdf',
    p_path: path,
    p_mime: 'application/pdf',
    p_size: bytes.length,
    p_text:
      p.name +
      ' ' +
      p.title +
      ' ' +
      p.years +
      ' años de experiencia en presupuestos.',
  })
  const r = await ok(
    c.functions.invoke('evaluation-report', {
      body: { candidate, mode: 'informe' },
    }),
  )
  if (!r?.report_id) throw Error('sin informe')
}
function viewport(a) {
  return a.device < 55
    ? { width: 1440, height: 900 }
    : a.device < 80
      ? { width: 390, height: 844 }
      : { width: 360, height: 800 }
}
async function screen(browser, event, save) {
  const { actor, type, job } = event,
    size = viewport(actor)
  const ctx = await browser.newContext({
    viewport: size,
    isMobile: size.width < 500,
    hasTouch: size.width < 500,
    serviceWorkers: 'block',
  })
  const page = await ctx.newPage()
  page.setDefaultTimeout(12000)
  let blocked = false
  const errors = []
  await ctx.route('**/*', (r) => {
    const u = new URL(r.request().url())
    if ([db, web].includes(u.origin)) return r.continue()
    if (!['fonts.googleapis.com', 'fonts.gstatic.com'].includes(u.hostname))
      blocked = true
    return r.abort()
  })
  await ctx.routeWebSocket('**/*', (ws) => ws.close())
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status())
  })
  page.on('pageerror', () => errors.push('UI'))
  const visit = async (path) => {
    await page.goto(web + path, { waitUntil: 'domcontentloaded' })
    await page.getByTestId('sim-banner').waitFor()
  }
  const click = async (name) => page.getByRole('button', { name }).click()
  const snap = async (tag) =>
    save(
      tag,
      await page.screenshot({
        mask: [page.locator('input[type=password],input[type=email]')],
      }),
    )
  try {
    await visit('/ingresar')
    const { email, password } = creds(actor)
    await page.locator('input[type=email]').fill(email)
    await page.locator('input[type=password]').fill(password)
    await click('Iniciar sesión')
    await page.waitForURL((u) => u.pathname !== '/ingresar')
    const path =
      type === 'retorno'
        ? actor.kind === 'consultora'
          ? '/vacantes'
          : '/'
        : type === 'proceso' || type === 'publicar'
          ? '/vacantes/nueva'
          : '/vacantes/' +
            event.jobId +
            (type === 'tablero'
              ? '/proceso'
              : type === 'cerrar'
                ? ''
                : '/externos')
    await visit(path)
    if (type === 'proceso' || type === 'publicar') {
      await page.getByPlaceholder('Ej.: Vendedor/a de tienda').fill(job.title)
      await page.locator('select').first().selectOption({ index: 1 })
      await page.getByText('Remota', { exact: true }).click()
      await page
        .locator('button.chip')
        .filter({ hasText: /^Completa$/ })
        .click()
      await page
        .locator('textarea')
        .first()
        .fill(
          'Proceso de prueba interno para coordinación y seguimiento de actividades.',
        )
      // «publicar» solo lo usa la prueba única de cierre (sim/prueba-cierre.cjs); el mes sigue guardando borradores.
      if (type === 'publicar')
        await page
          .getByRole('checkbox', { name: /Confirmo que esta oferta es real/ })
          .check()
      await snap('formulario')
      await click(type === 'publicar' ? 'Publicar' : 'Guardar borrador')
      await page.waitForURL((u) => u.pathname !== path)
    } else if (['importar', 'duplicado'].includes(type)) {
      await click('Importar postulantes')
      const csv = [
        'Nombre completo,Correo,Cargo',
        ...profiles(job).map((p) => [p.name, p.email, p.title].join(',')),
      ].join('\n')
      await page.locator('input[type=file][accept*="csv"]').setInputFiles({
        name: 'prueba-ñ.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(csv),
      })
      await page.getByRole('button', { name: /^Importar \(/ }).waitFor()
      const box = page
        .locator('label input[type=checkbox]:not([aria-label])')
        .last()
      if (await box.count()) await box.check()
      await click(/^Importar \(/)
      await page.getByText('Ver postulantes', { exact: true }).waitFor()
      const expected = type === 'duplicado' ? 0 : job.count
      await page
        .getByText(new RegExp('^' + expected + ' registros? importado'))
        .first()
        .waitFor()
    } else if (type === 'contratar') {
      const person = profiles(job)[event.index]
      const stage = page
        .locator('.card')
        .filter({
          has: page.getByRole('checkbox', {
            name: 'Seleccionar a ' + person.name,
            exact: true,
          }),
        })
        .getByRole('combobox', { name: 'Etapa' })
      await Promise.all([
        page.waitForResponse((r) => {
          const url = new URL(r.url())
          return (
            r.request().method() === 'PATCH' &&
            url.origin === db &&
            url.pathname === '/rest/v1/external_applicants' &&
            url.searchParams.get('id') === 'eq.' + event.personId &&
            r.ok()
          )
        }),
        stage.selectOption('contratado'),
      ])
      await page.reload()
      await stage
        .locator('option:checked')
        .filter({ hasText: 'Contratado/a' })
        .waitFor({ state: 'attached' })
    } else if (type === 'cerrar') {
      await page.getByRole('button', { name: 'Guardar borrador' }).waitFor()
      if (blocked || errors.length) throw Error('pantalla')
      if (event.status === 'draft') {
        if (await page.getByRole('button', { name: 'Cerrar vacante' }).count())
          throw Error('cierre inesperado')
        await snap('borrador')
        return {
          no_evaluable: 'Borrador interno sin cierre en la interfaz',
          size,
        }
      }
      if (event.status !== 'published') throw Error('estado inesperado')
      await click('Cerrar vacante')
      await page.waitForURL((u) => u.pathname !== path)
    } else if (type === 'tablero')
      await page.getByText(job.title, { exact: false }).first().waitFor()
    else if (type === 'retorno') {
      // El menú de escritorio también contiene «Vacantes» en móvil.
      await page.getByRole('heading', {
        level: 2, name: 'Vacantes', exact: true,
      }).waitFor()
      await page
        .getByRole('combobox', { name: 'Ordenar vacantes' })
        .or(page.getByText('Crea tu primera vacante', { exact: true }))
        .waitFor()
      if (new URL(page.url()).pathname !== path) throw Error('ruta de retorno')
    } else throw Error('pantalla desconocida')
    if (
      new URL(page.url()).pathname === '/ingresar' ||
      blocked ||
      errors.length ||
      (await page.getByTestId('load-error').count())
    )
      throw Error('pantalla')
    await snap('resultado')
    return { path: path.replace(event.jobId, ':id'), size }
  } catch (e) {
    await snap('fallo').catch(() => {})
    throw e
  } finally {
    await ctx.close()
  }
}
const ui = [
  'proceso',
  'importar',
  'tablero',
  'duplicado',
  'retorno',
  'contratar',
  'cerrar',
]
async function perform(admin, browser, e, save) {
  const { actor, type, job } = e
  if (type === 'alta') return signup(admin, actor)
  if (type === 'retorno') return screen(browser, e, save)
  const c = client(process.env.SIM_ANON_KEY)
  const { user } = await ok(c.auth.signInWithPassword(creds(actor)))
  const company = (
    await ok(c.from('companies').select('id').eq('owner_id', user.id).single())
  ).id
  const find = () =>
    ok(
      c
        .from('jobs')
        .select('id,status')
        .eq('company_id', company)
        .eq('title', job.title)
        .single(),
    )
  if (type === 'proceso') {
    const result = await screen(browser, e, save)
    await find()
    return result
  }
  if (type === 'publicar') {
    const result = await screen(browser, e, save)
    if ((await find()).status !== 'published') throw Error('publicación')
    return result
  }
  const { id, status } = await find()
  const candidates = () =>
    ok(c.from('external_applicants').select('id,email,stage').eq('job_id', id))
  if (type === 'cerrar') {
    const result = await screen(browser, { ...e, jobId: id, status }, save)
    if ((await find()).status !== (result.no_evaluable ? 'draft' : 'closed'))
      throw Error('cierre')
    return result
  }
  if (ui.includes(type)) {
    const personId =
      type === 'contratar'
        ? (await candidates()).find(
            (x) => x.email === profiles(job)[e.index].email,
          )?.id
        : undefined
    if (type === 'contratar' && !personId) throw Error('falta ficha')
    const result = await screen(browser, { ...e, jobId: id, personId }, save)
    const rows = await candidates()
    if (
      personId &&
      !rows.some((x) => x.id === personId && x.stage === 'contratado')
    )
      throw Error('contratación')
    if (
      rows.length !== job.count ||
      !profiles(job).every((p) => rows.some((x) => x.email === p.email))
    )
      throw Error('recuento')
    return result
  }
  if (type === 'informe') return report(c, company, job)
  const person = (await candidates()).find(
    (p) => p.email === profiles(job)[e.index].email,
  )
  if (!person) throw Error('falta ficha')

  if (type !== 'entrevista') throw Error('acción desconocida')
  await rpc(c, 'ext_interview_propose', {
    p_external: person.id,
    p: {
      starts_at: dateAt(e.date, 1) + 'T' + (13 + (job.number % 7)) + ':00:00Z',
      minutes: 30,
      mode: 'presencial',
      address: 'Oficina SIM',
      comuna: 'Talca',
      notes: 'Ensayo interno',
    },
  })
}
module.exports = {
  screen,
  ref,
  web,
  db,
  client,
  ok,
  rpc,
  ui,
  perform,
  viewport,
  rut,
}
