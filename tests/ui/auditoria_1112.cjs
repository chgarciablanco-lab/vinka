// Auditoría 11-12 (datos simulados en el navegador): fallas de lectura con sesión válida, enlaces públicos con 503,
// bandejas con el servidor caído, textos según el canal de correo real, reportes filtrados y renovación en hora de Chile.
const { BASE } = require('./_config.cjs')
const { chromium, devices } = require('playwright')
const { execFileSync } = require('child_process')
const fs = require('fs'); const os = require('os'); const path = require('path')
const UID = '11111111-1111-1111-1111-111111111111', CO = '22222222-2222-2222-2222-222222222222', JOB = '44444444-4444-4444-4444-444444444444', JOB2 = '45454545-4545-4545-4545-454545454545'
const TOK = '99999999-9999-9999-9999-999999999999', EID = '77777777-7777-7777-7777-777777777777'
const iso = (d) => new Date(Date.now() + d * 86400000).toISOString()
const nova = { id: CO, display_name: 'Nova Retail', kind: 'empresa', parent_id: null, verification_status: 'verified', slug: 'nova', clients: 0, managed_by: null }
const DOWN = { __http: 503 }
const hidden = { hidden: true, tour: true, new: false, done: 6, total: 6, steps: [] }
const plans = [{ id: 'pyme', name: 'Pyme', price_clp: 29990, max_active_jobs: 5, max_members: 3, ai_monthly: 200, sort: 2, promo_credits: 1, promo_days: 7, public: true }]
const ROLE = {
  empresa: { tables: { profiles: { id: UID, role: 'company', first_name: 'Nova', last_name: 'T' } }, rpc: { my_companies: [{ company_id: CO, role: 'owner', inherited: false, companies: nova }], my_onboarding: hidden } },
  postulante: { tables: { profiles: { id: UID, role: 'candidate', first_name: 'Camila', last_name: 'R' }, candidate_profiles: { user_id: UID, onboarding_done: true, headline: 'Vendedora', comuna: 'Talca', region: 'Maule' } }, rpc: { my_onboarding: hidden } },
  asesor: { tables: { profiles: { id: UID, role: 'advisor', first_name: 'Paula', last_name: 'R' }, advisors: { user_id: UID, active: true, terms_accepted_at: iso(-9) } }, rpc: { my_onboarding: hidden } },
}

// tables y rpc: valor, función (url, request) → valor, o DOWN (falla 503). Las lecturas «una fila» devuelven el objeto.
async function ctxFor(b, device, { session = true, tables = {}, rpc = {}, calls = [], opts = {} }) {
  const ctx = await b.newContext({ ...device, ...opts, acceptDownloads: true })
  await ctx.addInitScript(([uid, co, session]) => {
    localStorage.setItem('vinka-splash', '1'); sessionStorage.setItem('vinka-splash-seen', '1'); localStorage.setItem('vinka-company', co)
    if (session) localStorage.setItem('sb-jifhlhbntcfnvmcpbexo-auth-token', JSON.stringify({ access_token: 'x.eyJzdWIiOiIxIn0.x', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 31536000, user: { id: uid, email: 't@example.com', aud: 'authenticated' } }))
  }, [UID, CO, session])
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort())
  await ctx.route(/supabase\.co/, async (route) => {
    const r = route.request(); const url = new URL(r.url()); const p = url.pathname
    const send = (x, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range', 'content-range': '*/0' }, body: JSON.stringify(x) })
    if (p.startsWith('/auth/v1/user')) return session ? send({ id: UID, email: 't@example.com', aud: 'authenticated' }) : send({}, 401)
    if (p.startsWith('/auth/') || p.startsWith('/storage/')) return send({})
    const name = p.startsWith('/rest/v1/rpc/') && p.split('/').pop()
    let v
    if (name) { calls.push(name); v = rpc[name]; if (typeof v === 'function') v = v(url, r); if (v === undefined) v = name.startsWith('my_') || name.endsWith('s') ? [] : null }
    else { const t = p.split('/').pop(); calls.push('t:' + t); v = tables[t]; if (typeof v === 'function') v = v(url, r) }
    if (v && v.__http) return send({ message: 'Service Unavailable' }, v.__http)
    const single = (r.headers()['accept'] || '').includes('vnd.pgrst.object')
    if (!name && single) return v ? send(Array.isArray(v) ? v[0] : v) : send({ code: 'PGRST116', message: 'no rows' }, 406)
    return send(name ? v : v ? (Array.isArray(v) ? v : [v]) : [])
  })
  return ctx
}
const go = async (p, path) => { await p.goto(BASE + path, { waitUntil: 'networkidle' }); await p.waitForTimeout(700); await p.evaluate(() => document.getElementById('splash')?.remove()) }
const text = (p) => p.locator('body').innerText()
// La librería de Supabase reintenta sola las lecturas con 503 (≈7 s) antes de informar el error: se espera ese desenlace
const settle = (p) => p.getByText(/No pudimos cargar/).first().waitFor({ timeout: 30000 }).catch(() => {})

;(async () => {
  const b = await chromium.launch(); const out = []; const errs = []
  for (const [label, device] of [['celular', devices['iPhone 13']], ['escritorio', { viewport: { width: 1366, height: 860 } }]]) {
    const page = async (cfg) => { const ctx = await ctxFor(b, device, cfg); const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); return { ctx, p } }

    // ---- 01: falla de lectura con sesión válida ----
    for (const [rol, broken, wrong] of [['empresa', 'profiles', /No encontramos tu empresa/], ['empresa', 'my_companies', /No encontramos tu empresa/], ['postulante', 'candidate_profiles', /Cuéntanos qué cargo buscas|qué cargo buscas/], ['asesor', 'advisors', /no está activa/]]) {
      let fail = true; const base = ROLE[rol]
      const wrap = (v) => () => (fail ? DOWN : v)
      const tables = { ...base.tables }, rpc = { ...base.rpc }
      if (broken in tables) tables[broken] = wrap(tables[broken]); else rpc[broken] = wrap(rpc[broken])
      const { ctx, p } = await page({ tables, rpc })
      await go(p, '/'); await settle(p)
      const t = await text(p)
      out.push(`[${label}] 01 ${rol} con «${broken}» caído: «No pudimos cargar tu cuenta» y no dice nada falso de la cuenta: ` + (/No pudimos cargar tu cuenta/.test(t) && !wrong.test(t)))
      fail = false; await p.getByRole('button', { name: 'Reintentar' }).click().catch(() => {}); await p.waitForTimeout(2500)
      const t2 = await text(p)
      out.push(`[${label}] 01 ${rol}: «Reintentar» recupera la cuenta: ` + (!/No pudimos cargar tu cuenta/.test(t2) && !wrong.test(t2)))
      await ctx.close()
    }
    { // la empresa NO se crea cuando la lectura falla (solo con una lectura exitosa y vacía)
      const calls = []
      const { ctx, p } = await page({ tables: { ...ROLE.empresa.tables, companies: (u, r) => (r.method() === 'POST' ? (calls.push('INSERT'), []) : []) }, rpc: { my_companies: DOWN }, calls })
      await go(p, '/')
      out.push(`[${label}] 01 con la lectura caída no se intenta crear la empresa: ` + !calls.includes('INSERT'))
      await ctx.close()
    }

    // ---- 02: enlaces públicos con 503 ----
    const PUB = [
      ['/entrevista/' + TOK, 'public_ext_interview', { company: 'Nova Retail', job_title: 'Bodeguero/a', candidate_name: 'Ana', status: 'propuesta', starts_at: iso(3), ends_at: iso(3.02), mode: 'online', meeting_url: '', address: '', comuna: '', notes: '' }, /Nova Retail/],
      ['/oferta/' + TOK, 'public_ext_offer', { offer: { id: 'o', position: 'Bodeguero/a', salary: 650000, salary_type: 'liquido', status: 'enviada', letter: { signer_name: 'Olga', signer_title: 'Gerenta' }, created_at: iso(-1), expires_on: '2030-01-01' }, company: { display_name: 'Nova Retail' }, candidate: { name: 'Ana' }, can_respond: true }, /Bodeguero\/a/],
      ['/proceso/' + TOK, 'public_ext_status', { first_name: 'Ana', company: { display_name: 'Nova Retail' }, job_title: 'Bodeguero/a', stage: 'nuevo', step: 1, since: iso(-2), interview: null, offer: null }, /este es tu proceso/],
      ['/invitacion/' + TOK, 'get_invitation', [{ company_name: 'Nova Retail', job_title: 'Bodeguero/a', full_name: 'Ana' }], /Nova Retail|Bodeguero/],
      ['/test/' + TOK, 'disc_open', { status: 'completado' }, /Test respondido/],
      ['/equipo/unirse/' + TOK, 'get_member_invite', [{ company_name: 'Nova Retail', email: 'eva@example.com', role: 'recruiter' }], /Nova Retail|equipo/i],
    ]
    for (const [route, rpcName, data, ok] of PUB) {
      let fail = true
      const { ctx, p } = await page({ session: false, rpc: { [rpcName]: () => (fail ? DOWN : data) } })
      await go(p, route); await settle(p)
      const t = await text(p)
      out.push(`[${label}] 02 ${route.split('/')[1]} con 503: error con «Reintentar», sin culpar al enlace: ` + (/No pudimos cargar/.test(t) && !/no es válido|venció|no disponible|no está disponible/i.test(t)))
      fail = false; await p.getByRole('button', { name: 'Reintentar' }).click().catch(() => {}); await p.waitForTimeout(1500)
      out.push(`[${label}] 02 ${route.split('/')[1]}: «Reintentar» en el mismo enlace recupera la pantalla: ` + ok.test(await text(p)))
      await ctx.close()
    }

    // ---- 03: bandejas con el servidor caído ----
    const BANDEJAS = [
      ['postulante', '/chats', { my_matches: DOWN }, {}, /Aún no tienes matches/],
      ['empresa', '/talento', { talent_pool: DOWN }, {}, /banco de talento está vacío/],
      ['empresa', '/agenda', { company_agenda: DOWN }, {}, /Sin horarios/],
      ['empresa', '/reportes', { company_report: DOWN }, {}, /Contratados/],
      ['empresa', '/plan', { company_plan: DOWN }, {}, /Plan actual|Período pagado/],
      ['empresa', '/avisos', {}, { notifications: DOWN }, /Sin avisos todavía/],
    ]
    for (const [rol, route, rpcDown, tabDown, emptyMsg] of BANDEJAS) {
      const { ctx, p } = await page({ tables: { ...ROLE[rol].tables, ...tabDown }, rpc: { ...ROLE[rol].rpc, ...rpcDown } })
      await go(p, route); await settle(p)
      const t = await text(p)
      out.push(`[${label}] 03 ${route} con 503: error recuperable (no «vacío» ni cargando a la vez): ` + (/No pudimos cargar/.test(t) && !emptyMsg.test(t) && await p.getByRole('button', { name: 'Reintentar' }).count() === 1))
      await ctx.close()
    }

    // ---- 04: no se promete correo mientras el correo no llega ----
    for (const [mode, promise] of [['demo', false], ['real', true]]) {
      const { ctx, p } = await page({ session: false, rpc: { email_channel: mode, public_ext_status: { first_name: 'Ana', company: { display_name: 'Nova Retail' }, job_title: 'Bodeguero/a', stage: 'nuevo', step: 1, since: iso(-2), interview: null, offer: null } } })
      await go(p, '/proceso/' + TOK)
      const t = await text(p)
      out.push(`[${label}] 04 «Tu proceso» en modo ${mode}: ${promise ? 'promete correo' : 'no promete correo e invita a volver a la página'}: ` + (promise ? /Te avisaremos por correo/.test(t) : !/avisaremos por correo/.test(t) && /Vuelve a esta página/.test(t)))
      await ctx.close()
    }
    { const ext = { id: EID, company_id: CO, job_id: JOB, full_name: 'Ana María Externa', email: 'ana@example.com', phone: '+56 9 1111 2222', headline: '', stage: 'nuevo', source: 'Importación', created_at: iso(-3), col: 'postulante', status_token: TOK }
      const { ctx, p } = await page({ tables: ROLE.empresa.tables, rpc: { ...ROLE.empresa.rpc, email_channel: 'demo', external_detail: { kind: 'externo', job: { id: JOB, title: 'Bodeguero/a', company_id: CO }, can_manage: true, my_id: UID, external: ext, evaluations: [], notes: [], events: [], tags: [], duplicates: [], team: [] } } })
      await go(p, `/vacantes/${JOB}/externo/${EID}`)
      out.push(`[${label}] 04 ficha en modo demo: pide compartir por WhatsApp porque el correo no le llega: ` + (await p.locator('[data-testid="demo-share"]').count() === 1))
      await ctx.close() }

    // ---- 08: Excel filtrado por vacante y embudo sin mezclar poblaciones ----
    { const jobs = [
        { id: JOB, title: 'Cargo A', status: 'published', created_at: iso(-5), views: 10, applied: 4, matches: 1, externals: 2, contacted: 3, interviewed: 2, offered: 1, hired: 1, rejected: 0, offers_sent: 1, offers_accepted: 1 },
        { id: JOB2, title: 'Cargo B', status: 'published', created_at: iso(-6), views: 5, applied: 1, matches: 0, externals: 0, contacted: 0, interviewed: 0, offered: 0, hired: 0, rejected: 0, offers_sent: 0, offers_accepted: 0 }]
      const { ctx, p } = await page({ tables: ROLE.empresa.tables, rpc: { ...ROLE.empresa.rpc, company_report: { days: 90, jobs, sources: [{ source: 'VINKA', total: 1, hired: 1 }] }, stage_times: [] } })
      await go(p, '/reportes')
      await p.locator('select').filter({ hasText: 'Todas las vacantes' }).selectOption(JOB); await p.waitForTimeout(300)
      const li = await p.locator('ol[aria-label="Embudo de selección"] li', { hasText: 'Contactados' }).innerText()
      out.push(`[${label}] 08 embudo: «Contactados» se compara con quienes entraron al proceso (100 %), nunca 300 %: ` + (/100%/.test(li) && !/300%/.test(await text(p))))
      const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: /Excel|Descargar/ }).first().click()])
      const file = path.join(os.tmpdir(), `vinka-rep-${Date.now()}.xlsx`); await dl.saveAs(file)
      const shared = execFileSync('unzip', ['-p', file, 'xl/sharedStrings.xml'], { encoding: 'utf8' }).toString()
      const strs = [...shared.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((m) => m[1])
      out.push(`[${label}] 08 Excel con Cargo A elegido: contiene Cargo A y no Cargo B, con hoja «Alcance» que lo explica: ` + (strs.includes('Cargo A') && !strs.includes('Cargo B') && strs.some((x) => /Toda la empresa/.test(x))))
      fs.rmSync(file, { force: true }); await ctx.close() }

    // ---- 11: renovación en hora de Chile con el dispositivo en UTC ----
    { const { ctx, p } = await page({ tables: { ...ROLE.empresa.tables, plans }, rpc: { ...ROLE.empresa.rpc, company_plan: { plan: plans[0], status: 'trial', trial_ends_at: iso(10), usage: { jobs: 1, members: 1, ai: 0, promos: 0 }, plans } }, opts: { timezoneId: 'UTC' } })
      await p.clock.install({ time: new Date('2026-12-31T23:30:00-03:00') }); await p.clock.resume()
      await go(p, '/plan')
      out.push(`[${label}] 11 dispositivo en UTC el 31-dic 23:30 de Chile: los cupos se renuevan «el 1 de enero»: ` + /se renuevan el 1 de enero/.test(await text(p)))
      await ctx.close() }
  }
  out.push('errores JS: ' + (errs.length ? [...new Set(errs)].slice(0, 3).join(' | ') : 'none'))
  console.log(out.join('\n')); await b.close()
})()
