// Cierre de la auditoría del 12-12-2026 (datos simulados, sin base real):
// - panel de solicitudes de datos: HTTP 503, desconexión y recuperación; nunca contadores en cero ni «Sin solicitudes» por un error
// - Mi cuenta: cargando / vacío / error / datos; reintento sin duplicar (misma clave); lectura de la respuesta registrada
// - «Tu proceso» sin cuenta: ve la respuesta y su lectura queda registrada; la solicitud nueva aparece en la lista
// - postular sin poder leer las preguntas de filtro no envía el interés (antes se saltaba el filtro)
// - vacantes de la empresa con error: no se muestra «Crea tu primera vacante» ni contadores en cero
// Cada comprobación es una aserción individual (tests/ui/_check.cjs), en celular y escritorio, con axe en las pantallas nuevas.
const fs = require('fs')
const { OUT, BASE } = require('./_config.cjs')
const { chromium, devices } = require('playwright')
const { checker } = require('./_check.cjs')
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')
const UID = '11111111-1111-1111-1111-111111111111', CO = '22222222-2222-2222-2222-222222222222', JOB = '33333333-3333-3333-3333-333333333333'
const TOK = '99999999-9999-9999-9999-999999999999'
const iso = (d) => new Date(Date.now() + d * 864e5).toISOString()
const SIZES = { celular: devices['iPhone 13'], escritorio: { viewport: { width: 1280, height: 860 } } }

// rpc[name]: valor, función(args) o { status } / 'abort' para simular 503 y desconexión
async function ctxFor(b, size, { logged, role = 'candidate', admin = false, tables = {}, rpc = {}, calls }) {
  const ctx = await b.newContext(SIZES[size])
  await ctx.addInitScript(([uid, logged]) => {
    localStorage.setItem('vinka-splash', '1'); sessionStorage.setItem('vinka-splash-seen', '1')
    if (logged) localStorage.setItem('sb-jifhlhbntcfnvmcpbexo-auth-token', JSON.stringify({ access_token: 'x.eyJzdWIiOiIxIn0.x', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: uid, email: 't@example.com', aud: 'authenticated' } }))
  }, [UID, logged])
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort())
  await ctx.route(/supabase\.co/, async (route) => {
    const r = route.request(); const path = new URL(r.url()).pathname; const single = (r.headers()['accept'] || '').includes('vnd.pgrst.object')
    const send = (x, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(x) })
    if (path.startsWith('/auth/v1/user')) return logged ? send({ id: UID, email: 't@example.com', aud: 'authenticated' }) : send({}, 401)
    if (path.startsWith('/auth/') || path.startsWith('/storage/') || path.startsWith('/realtime')) return send({})
    const name = path.startsWith('/rest/v1/rpc/') && path.split('/').pop()
    const t = !name && path.split('/').pop()
    const key = name || t
    const v0 = name ? rpc[name] : tables[t]
    const v = typeof v0 === 'function' ? v0(JSON.parse(r.postData() || '{}'), r) : v0
    if (name) calls.push(name + ' ' + (r.postData() || ''))
    else if (r.method() !== 'GET') calls.push(r.method() + ' ' + t + ' ' + (r.postData() || ''))
    if (v === 'abort') return route.abort('internetdisconnected')
    if (v && v.__status) return send({ message: 'Service Unavailable', code: String(v.__status) }, v.__status)
    if (name) return send(v !== undefined ? v : name === 'my_onboarding' ? { hidden: true, tour: true, steps: [] } : name.startsWith('my_') ? [] : null)
    if (key === 'profiles') return single ? send({ id: UID, role, first_name: 'Prueba', last_name: 'VINKA', terms_version: '2.0' }) : send([{ id: UID, role }])
    if (key === 'admins') return admin ? (single ? send({ user_id: UID }) : send([{ user_id: UID }])) : (single ? route.fulfill({ status: 406, contentType: 'application/json', body: '{"code":"PGRST116"}' }) : send([]))
    if (r.method() !== 'GET') return send([])
    if (single) return v ? send(Array.isArray(v) ? v[0] : v) : route.fulfill({ status: 406, contentType: 'application/json', body: '{"code":"PGRST116"}' })
    return send(v ? (Array.isArray(v) ? v : [v]) : [])
  })
  return ctx
}
const axeRun = async (p) => { await p.addScriptTag({ content: AXE }); return p.evaluate(async () => (await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } })).violations.map((v) => `${v.id}(${v.nodes.length})`)) }
const settle = (p, ms = 700) => p.waitForTimeout(ms)

const REQS = [
  { id: 'a1', kind: 'supresion', status: 'resuelta', name: 'Ana Prueba', email: 'ana@example.com', account: false, company: 'Nova Retail', created_at: iso(-6), due_at: iso(24), resolved_at: iso(-1), resolved_by: 'Admin', response: 'Borramos sus datos.',
    comm: { status: 'fallida', channel: 'correo', at: iso(-1), detail: 'error_proveedor', communicated: false } },
  { id: 'a2', kind: 'acceso', status: 'resuelta', name: 'Beto Prueba', email: 'beto@example.com', account: false, created_at: iso(-5), due_at: iso(25), resolved_at: iso(-1), resolved_by: 'Admin', response: 'Adjuntamos sus datos.',
    comm: { status: 'demo', channel: 'correo', at: iso(-1), detail: 'Modo demo: no salió a la persona', communicated: false } },
  { id: 'a3', kind: 'revision_humana', status: 'resuelta', name: 'Camila Prueba', email: 'camila@example.com', account: true, created_at: iso(-4), due_at: iso(26), resolved_at: iso(-2), resolved_by: 'Admin', response: 'Revisamos el puntaje.',
    comm: { status: 'leida', channel: 'cuenta', at: iso(-1), communicated: true } },
  { id: 'a4', kind: 'oposicion', status: 'recibida', name: 'Diego Prueba', email: 'diego@example.com', account: true, created_at: iso(-40), due_at: iso(-10), comm: { status: 'sin_respuesta', communicated: false } },
]

;(async () => {
  const b = await chromium.launch(); const c = checker(); const errs = []
  const track = (p, tag) => p.on('pageerror', (e) => errs.push(`${tag}: ${e.message}`))
  const axeAll = []
  // Un paso que se cae no detiene los demás: queda como comprobación fallida con su motivo
  const step = async (name, fn) => { try { await fn() } catch (e) { c.ok(name + ': terminó sin error', false, String(e.message).split('\n')[0]) } }

  for (const size of Object.keys(SIZES)) {
    // 1) Panel de administración: 503 → error con Reintentar (sin ceros ni «Sin solicitudes») → datos → desconexión: conserva → recupera
    await step(`${size} · bloque 1`, async () => {
      const calls = []; let mode = 503
      const ctx = await ctxFor(b, size, { logged: true, admin: true, calls, rpc: {
        admin_privacy_requests: () => (mode === 503 ? { __status: 503 } : mode === 'abort' ? 'abort' : REQS),
        admin_privacy_resend: () => ({ ok: true }) } })
      const p = await ctx.newPage(); track(p, 'admin ' + size)
      await p.goto(BASE + '/solicitudes-datos', { waitUntil: 'networkidle' }); await settle(p, 1000)
      let t = await p.locator('main, body').first().innerText()
      c.ok(`${size} · admin con 503: muestra el error con Reintentar`, (await p.getByTestId('load-error').count()) === 1 && (await p.getByRole('button', { name: 'Reintentar' }).count()) >= 1)
      c.ok(`${size} · admin con 503: no dice «Sin solicitudes»`, !/Sin solicitudes/.test(t))
      c.ok(`${size} · admin con 503: no muestra contadores (ni en cero)`, (await p.getByTestId('admin-privacy').count()) === 0 && !/Abiertas/.test(t))
      await p.screenshot({ path: OUT + `cierre-admin-503-${size}.png` })
      mode = 'ok'
      await p.getByRole('button', { name: 'Reintentar' }).first().click(); await settle(p, 900)
      t = await p.getByTestId('admin-privacy').innerText()
      c.ok(`${size} · admin al reintentar: carga las 4 solicitudes`, (await p.getByTestId('admin-privacy-item').count()) === 4)
      c.ok(`${size} · admin: «Sin comunicar» cuenta la fallida y la demo (2), no la leída`, /Sin comunicar\s*2/.test(t))
      c.ok(`${size} · admin: «Vencidas» cuenta la abierta fuera de plazo (1)`, /Vencidas\s*1/.test(t))
      const badges = await p.getByTestId('comm-status').allInnerTexts()
      c.ok(`${size} · admin: estado de comunicación por solicitud (fallido, demo, leída)`, badges.length === 3 && /Envío fallido/.test(badges[0]) && /buzón de prueba/.test(badges[1]) && /Leída por la persona/.test(badges[2]))
      c.ok(`${size} · admin: la respuesta en demo no figura como enviada`, !/^Enviada/.test(badges[1]))
      c.ok(`${size} · admin: canal y fecha visibles`, /Canal: correo/.test(badges[0]) && /Canal: cuenta/.test(badges[2]))
      if (size === 'escritorio') axeAll.push(...(await axeRun(p)).map((x) => 'admin ' + x))
      // Desconexión durante la recarga (tras «Reintentar envío»): se conservan los datos con aviso
      mode = 'abort'
      await p.getByRole('button', { name: 'Reintentar envío' }).click(); await settle(p, 3400)
      c.ok(`${size} · admin: «Reintentar envío» llama al reenvío de esa solicitud`, calls.some((x) => x.startsWith('admin_privacy_resend') && x.includes('"a1"')))
      c.ok(`${size} · admin desconectado: conserva las 4 solicitudes`, (await p.getByTestId('admin-privacy-item').count()) === 4)
      c.ok(`${size} · admin desconectado: avisa que muestra lo último cargado`, /Mostramos lo último que cargamos/.test(await p.getByTestId('load-error').innerText()))
      await p.screenshot({ path: OUT + `cierre-admin-desconectado-${size}.png` })
      mode = 'ok'
      await p.getByTestId('load-error').getByRole('button', { name: 'Reintentar' }).click(); await settle(p, 900)
      c.ok(`${size} · admin recuperado: desaparece el aviso y siguen los datos`, (await p.getByTestId('load-error').count()) === 0 && (await p.getByTestId('admin-privacy-item').count()) === 4)
      await ctx.close()
    })

    // 2) Mi cuenta: cargando → error (sin «vacío») → datos; enviar con reintento usa la misma clave; lectura registrada
    await step(`${size} · bloque 2`, async () => {
      const calls = []; let mode = 'slow-503'; const keys = []; let createFails = 1
      const mine = [{ id: 'm1', kind: 'acceso', status: 'resuelta', due_at: iso(20), created_at: iso(-3), resolved_at: iso(-1), response: 'Te enviamos tu copia.', seen_at: null }]
      const ctx = await ctxFor(b, size, { logged: true, calls,
        tables: { candidate_profiles: { user_id: UID, onboarding_done: true, is_public: true, headline: 'Vendedora' } },
        rpc: { job_feed: [],
          my_privacy_requests: () => (mode === 'ok' ? mine : { __status: 503 }),
          privacy_request_create: (a) => { keys.push(a.p_key); if (createFails-- > 0) return 'abort'; return { id: 'm2', due_at: iso(30), ...(keys.length > 1 ? { repeated: false } : {}) } },
          privacy_mark_seen: 1 } })
      const p = await ctx.newPage(); track(p, 'cuenta ' + size)
      // la primera respuesta tarda: se ve «Cargando…», no «sin solicitudes»
      await p.route(/rpc\/my_privacy_requests/, async (r) => { await new Promise((res) => setTimeout(res, 1200)); r.fallback() })
      await p.goto(BASE + '/cuenta', { waitUntil: 'domcontentloaded' }); await settle(p, 700)
      c.ok(`${size} · cuenta: mientras carga muestra «Cargando tus solicitudes…»`, (await p.getByTestId('privacy-loading').count()) === 1)
      await settle(p, 1500)
      const box = p.getByTestId('my-data')
      c.ok(`${size} · cuenta con 503: error con Reintentar y sin lista`, (await box.getByTestId('load-error').count()) === 1 && (await box.getByTestId('privacy-list').count()) === 0)
      await p.unroute(/rpc\/my_privacy_requests/)
      mode = 'ok'
      await box.getByRole('button', { name: 'Reintentar' }).click(); await settle(p, 900)
      c.ok(`${size} · cuenta al reintentar: muestra la respuesta`, /Te enviamos tu copia/.test(await box.getByTestId('privacy-list').innerText()))
      c.ok(`${size} · cuenta: ver la respuesta registra su lectura`, calls.some((x) => x.startsWith('privacy_mark_seen')))
      // falla temporal después de tener datos: se conservan
      mode = '503'
      await p.getByRole('button', { name: 'Hacer una solicitud' }).click(); await settle(p, 300)
      await p.locator('select').last().selectOption('rectificacion')
      await p.locator('textarea').last().fill('Mi segundo apellido está mal escrito.')
      await p.getByRole('button', { name: 'Enviar solicitud' }).click(); await settle(p, 900)
      c.ok(`${size} · cuenta: si se corta al enviar, muestra el error y no da por recibida`, !/Recibimos tu solicitud/.test(await p.locator('body').innerText()))
      await p.getByRole('button', { name: 'Enviar solicitud' }).click(); await settle(p, 900)
      c.ok(`${size} · cuenta: el reintento usa la misma clave (no duplica)`, keys.length === 2 && !!keys[0] && keys[0] === keys[1])
      c.ok(`${size} · cuenta: tras el reintento, «Recibimos tu solicitud» con plazo`, /Recibimos tu solicitud/.test(await p.locator('body').innerText()))
      await p.keyboard.press('Escape'); await settle(p, 900)
      c.ok(`${size} · cuenta: la recarga fallida conserva las solicitudes anteriores`, /Te enviamos tu copia/.test(await box.innerText()) && /Mostramos lo último/.test(await box.innerText()))
      if (size === 'escritorio') axeAll.push(...(await axeRun(p)).map((x) => 'cuenta ' + x))
      await p.screenshot({ path: OUT + `cierre-cuenta-${size}.png`, fullPage: true })
      await ctx.close()
    })

    // 3) Sin cuenta: «Tu proceso» muestra la respuesta, registra su lectura y agrega la solicitud nueva
    await step(`${size} · bloque 3`, async () => {
      const calls = []
      const ctx = await ctxFor(b, size, { logged: false, calls, rpc: {
        public_ext_status: { first_name: 'Ana', company: { display_name: 'Nova Retail' }, job_title: 'Bodeguero/a', stage: 'nuevo', step: 1, since: iso(-2), source: 'Computrabajo', interview: null, offer: null,
          privacy_requests: [{ id: 'x1', kind: 'acceso', status: 'resuelta', due_at: iso(20), created_at: iso(-4), resolved_at: iso(-1), response: 'Estos son tus datos: nombre y correo.' }] },
        public_privacy_request: { id: 'x2', due_at: iso(30) }, public_privacy_seen: 1 } })
      const p = await ctx.newPage(); track(p, 'proceso ' + size)
      await p.goto(BASE + '/proceso/' + TOK, { waitUntil: 'networkidle' }); await settle(p)
      const box = p.getByTestId('tus-datos')
      c.ok(`${size} · tu proceso: muestra la respuesta a su solicitud`, /Estos son tus datos/.test(await box.innerText()))
      c.ok(`${size} · tu proceso: registra que la vio por su enlace`, calls.some((x) => x.startsWith('public_privacy_seen') && x.includes(TOK)))
      await box.getByRole('button', { name: 'Hacer otra solicitud' }).click()
      await box.locator('select').selectOption('supresion'); await box.locator('textarea').fill('Quiero que borren mis datos.')
      await box.getByRole('button', { name: 'Enviar solicitud' }).click(); await settle(p)
      c.ok(`${size} · tu proceso: envía con clave y la nueva aparece en la lista`, calls.some((x) => x.startsWith('public_privacy_request') && /"p_key":"[0-9a-f-]{36}"/.test(x)) && (await box.getByTestId('privacy-list').locator('li').count()) === 2)
      if (size === 'escritorio') axeAll.push(...(await axeRun(p)).map((x) => 'proceso ' + x))
      await ctx.close()
    })

    // 4) Postular: si no se pueden leer las preguntas de filtro, no se envía el interés
    await step(`${size} · bloque 4`, async () => {
      const calls = []
      const ctx = await ctxFor(b, size, { logged: true, calls,
        tables: { candidate_profiles: { user_id: UID, onboarding_done: true, is_public: true, headline: 'Vendedora' }, jobs: { __status: 503 } },
        rpc: { job_feed: [], candidate_job_detail: { job: { id: JOB, title: 'Bodeguero/a', status: 'published', open: true, created_at: iso(-2), has_questions: true, requirements: [], comuna: 'Talca', modality: 'Presencial' }, company: { display_name: 'Nova Retail' }, my_action: null } } })
      const p = await ctx.newPage(); track(p, 'vacante ' + size)
      await p.goto(BASE + '/vacante/' + JOB, { waitUntil: 'networkidle' }); await settle(p)
      const btn = p.getByRole('button', { name: 'Me interesa' })
      if (await btn.count()) {
        await btn.first().click()
        await p.getByText(/No pudimos cargar las preguntas/).first().waitFor({ timeout: 15000 }).catch(() => {})
        c.ok(`${size} · vacante: sin preguntas de filtro no se envía el interés`, !calls.some((x) => x.includes('candidate_job_actions')))
        c.ok(`${size} · vacante: avisa que no pudo cargar las preguntas`, /No pudimos cargar las preguntas/.test(await p.locator('body').innerText()))
      } else c.ok(`${size} · vacante: se abrió la ficha de la vacante`, false, 'no apareció «Me interesa» en /vacante/' + JOB)
      await ctx.close()
    })

    // 5) Empresa: vacantes con error → error con Reintentar, nunca «Crea tu primera vacante» ni contadores en 0
    await step(`${size} · bloque 5`, async () => {
      const calls = []; let jobsMode = 503
      const company = { id: CO, display_name: 'Nova Retail', verification_status: 'verified', slug: 'nova-retail', require_approval: false }
      const ctx = await ctxFor(b, size, { logged: true, role: 'company', calls,
        tables: { company_members: [{ company_id: CO, role: 'owner', created_at: iso(-100), companies: company }],
          jobs: () => (jobsMode === 503 ? { __status: 503 } : [{ id: JOB, company_id: CO, title: 'Bodeguero/a', status: 'published', created_at: iso(-3) }]) },
        rpc: { company_stats: { __status: 503 }, my_companies: [{ company_id: CO, role: 'owner', created_at: iso(-100), companies: company }] } })
      const p = await ctx.newPage(); track(p, 'empresa ' + size)
      await p.goto(BASE + '/', { waitUntil: 'networkidle' })
      // la lectura de una tabla con 503 se reintenta sola unas veces antes de dar el error: se espera hasta 15 s
      await p.getByText('No pudimos cargar tus vacantes').first().waitFor({ timeout: 15000 }).catch(() => {})
      const t = await p.locator('body').innerText()
      c.ok(`${size} · empresa con 503: no dice «Crea tu primera vacante»`, !/Crea tu primera vacante/.test(t))
      c.ok(`${size} · empresa con 503: muestra error con Reintentar`, /No pudimos cargar tus vacantes/.test(t))
      jobsMode = 'ok'
      await p.getByRole('button', { name: 'Reintentar' }).first().click(); await settle(p, 900)
      const t2 = await p.locator('body').innerText()
      c.ok(`${size} · empresa al reintentar: aparece la vacante`, /Bodeguero\/a/.test(t2))
      c.ok(`${size} · empresa sin contadores cargados: muestra «—», no 0`, /—\s*\n?\s*Interesados/.test(t2) || /Interesados[\s\S]{0,40}—/.test(t2))
      await ctx.close()
    })
  }

  c.ok('accesibilidad (axe) en las pantallas nuevas: sin violaciones', axeAll.length === 0, axeAll.join(' '))
  c.print([`errores JS: ${errs.length ? errs.slice(0, 3).join(' | ') : 'none'}`])
  await b.close()
})()
