// «Tu proceso» para postulantes sin cuenta (datos simulados)
const { BASE } = require('./_config.cjs')
const { chromium, devices } = require('playwright')
const SHOTS = process.env.SHOTS // carpeta opcional para guardar capturas de revisión
const snap = async (p, label, name) => { if (SHOTS && label === 'celular') await p.screenshot({ path: `${SHOTS}/${name}.png` }) }
const UID = '11111111-1111-1111-1111-111111111111', CO = '22222222-2222-2222-2222-222222222222', JOB = '44444444-4444-4444-4444-444444444444'
const EID = '77777777-7777-7777-7777-777777777777', IV = '88888888-8888-8888-8888-888888888888', TOK = '99999999-9999-9999-9999-999999999999'
const company = { id: CO, display_name: 'Nova Retail', kind: 'empresa', parent_id: null, verification_status: 'verified', slug: 'nova', clients: 0, managed_by: null }
const hidden = { hidden: true, tour: true, new: false, done: 6, total: 6, steps: [] }
const inDays = (n, h = 10) => { const d = new Date(Date.now() + n * 864e5); d.setUTCHours(h + 3, 0, 0, 0); return d.toISOString() }
const START = inDays(3), END = new Date(new Date(START).getTime() + 30 * 60000).toISOString()
const external = { id: EID, company_id: CO, job_id: JOB, full_name: 'Ana María Externa', email: 'ana@example.com', phone: '+56 9 1111 2222', headline: 'Bodeguera', notes: '', stage: 'nuevo', source: 'Importación', invite_status: null, linked_user_id: null, created_at: '2026-12-01T12:00:00Z', col: 'postulante' }
const detail = { kind: 'externo', job: { id: JOB, title: 'Bodeguero/a', company_id: CO }, can_manage: true, my_id: UID, external, evaluations: [], notes: [], events: [], tags: [], duplicates: [], team: [{ id: UID, name: 'Nova R' }] }
const mailBody = 'Hola Ana,\n\nNova Retail te propone una entrevista para Bodeguero/a.\n\nCuándo: martes\n\nConfirma o pide otro horario aquí (no necesitas crear una cuenta):'
const ivRow = (status, extra = {}) => ({ id: IV, status, starts_at: START, ends_at: END, mode: 'online', meeting_url: 'https://meet.example.com/xyz', address: '', comuna: '', notes: 'Trae tu carnet', candidate_note: '', cancelled_by: null, cancel_reason: '', path: '/entrevista/' + TOK,
  mails: [{ id: 'm1', kind: 'ext_interview_proposed', to_email: 'ana@example.com', to_name: 'Ana María Externa', subject: 'Nova Retail te propone una entrevista para Bodeguero/a', body: mailBody, link_path: '/entrevista/' + TOK, status: 'simulado', created_at: new Date().toISOString() }], ...extra })

async function ctxFor(b, device, { logged, rpc, calls }) {
  const ctx = await b.newContext(device)
  await ctx.addInitScript(([uid, co, logged]) => {
    localStorage.setItem('vinka-splash', '1'); sessionStorage.setItem('vinka-splash-seen', '1')
    if (logged) { localStorage.setItem('sb-jifhlhbntcfnvmcpbexo-auth-token', JSON.stringify({ access_token: 'x.eyJzdWIiOiIxIn0.x', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: uid, email: 't@example.com', aud: 'authenticated' } })); localStorage.setItem('vinka-company', co) }
  }, [UID, CO, logged])
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {})
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort())
  await ctx.route(/supabase\.co/, async (route) => {
    const r = route.request(); const path = new URL(r.url()).pathname
    const send = (x, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(x) })
    if (path.startsWith('/auth/v1/user')) return logged ? send({ id: UID, email: 't@example.com', aud: 'authenticated' }) : send({}, 401)
    if (path.startsWith('/auth/') || path.startsWith('/storage/')) return send({})
    const name = path.startsWith('/rest/v1/rpc/') && path.split('/').pop()
    if (name) { calls.push([name, r.postData() || '']); const v = rpc[name]; if (v && v.__error) return send({ message: v.__error }, 400); return send(typeof v === 'function' ? v(JSON.parse(r.postData() || '{}')) : v !== undefined ? v : name.startsWith('my_') || name.endsWith('s') ? [] : null) }
    const t = path.split('/').pop()
    if (t === 'profiles') return send(logged ? [{ id: UID, role: 'company', first_name: 'Nova', last_name: 'R' }] : [])
    if (t === 'jobs') return send([{ id: JOB, company_id: CO, title: 'Bodeguero/a', status: 'published', comuna: 'Talca', modality: 'presencial', created_at: new Date().toISOString() }])
    return send([])
  })
  return ctx
}


const OID = '66666666-6666-6666-6666-666666666666', OTOK = '55555555-5555-5555-5555-555555555555'
const offerRow = (status, extra = {}) => ({ id: OID, external_id: EID, company_id: CO, job_id: JOB, position: 'Bodeguero/a', salary: 650000, salary_type: 'liquido', start_date: '2030-01-15', contract: 'Indefinido', schedule: 'Completa', location: 'Talca', benefits: 'Colación', message: '', expires_on: '2030-01-05', letter: { signer_name: 'Olga Dueña', signer_title: 'Gerenta' }, status, response_note: '', responded_at: null, created_at: new Date().toISOString(), sent_at: new Date().toISOString(), expired: false, path: '/oferta/' + OTOK, sender: 'Olga Dueña', can_approve: false,
  mails: [{ id: 'mo', kind: 'ext_offer_sent', to_email: 'ana@example.com', to_name: 'Ana María Externa', subject: 'Nova Retail te envió una carta oferta: Bodeguero/a', body: 'Hola Ana,\n\nNova Retail quiere ofrecerte el cargo de Bodeguero/a.\n\nRenta mensual: $650.000 líquido', link_path: '/oferta/' + OTOK, status: 'simulado', created_at: new Date().toISOString() }], ...extra })
const pubOffer = (status, can = true) => ({ offer: { id: OID, position: 'Bodeguero/a', salary: 650000, salary_type: 'liquido', start_date: '2030-01-15', contract: 'Indefinido', schedule: 'Completa', location: 'Talca', benefits: 'Colación', message: '', expires_on: '2030-01-05', letter: { signer_name: 'Olga Dueña', signer_title: 'Gerenta' }, status, response_note: '', responded_at: null, created_at: new Date().toISOString() },
  company: { display_name: 'Nova Retail', legal_name: 'Nova Retail SpA', rut: '76.111.222-8', comuna: 'Talca', region: 'Maule', website: '', logo_path: null }, candidate: { name: 'Ana María Externa' }, job_title: 'Bodeguero/a', sender: 'Olga Dueña', can_respond: can })
const co = (extra) => ({ my_onboarding: hidden, my_companies: [{ company_id: CO, role: 'owner', inherited: false, companies: company }], external_detail: detail, ext_interviews_for: [], company_agenda: [], ...extra })
// «Tu proceso» (datos simulados): la persona sin cuenta ve su etapa, lo pendiente y el resultado; la empresa comparte el enlace.
const STK = '33333333-3333-3333-3333-333333333333'
const base = { first_name: 'Ana', company: { display_name: 'Nova Retail', logo_path: null }, job_title: 'Bodeguero/a', since: '2026-12-01T12:00:00Z', interview: null, offer: null }
const st = (stage, step, extra = {}) => ({ ...base, stage, step, ...extra })
;(async () => {
  const b = await chromium.launch(); const out = []; const errs = []
  for (const [label, device] of [['celular', devices['iPhone 13']], ['escritorio', { viewport: { width: 1366, height: 860 } }]]) {
    const go = async (p, path) => { await p.goto(BASE + path, { waitUntil: 'networkidle' }); await p.waitForTimeout(700); await p.evaluate(() => document.getElementById('splash')?.remove()) }
    const page = async (rpc) => { const calls = []; const ctx = await ctxFor(b, device, { logged: false, calls, rpc }); const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); return { ctx, p, calls } }
    const cases = [
      ['recibida', st('nuevo', 1), /Hola Ana, este es tu proceso/, /no tienes nada pendiente/, null],
      ['entrevista propuesta', st('entrevista', 3, { interview: { status: 'propuesta', starts_at: START, ends_at: END, mode: 'online', path: '/entrevista/' + TOK } }), /Te propusieron una entrevista/i, /videollamada/, 'Confirmar o pedir otro horario'],
      ['pidió otro horario', st('entrevista', 3, { interview: { status: 'pide_otro', starts_at: START, ends_at: END, mode: 'online', path: '/entrevista/' + TOK } }), /Pediste otro horario/i, /te propondrá un nuevo horario/, null],
      ['entrevista sin mover la etapa', st('nuevo', 1, { interview: { status: 'propuesta', starts_at: START, ends_at: END, mode: 'online', path: '/entrevista/' + TOK } }), /Te propusieron una entrevista/i, /Etapa actual/, 'Confirmar o pedir otro horario'],
      ['carta enviada', st('oferta', 4, { offer: { status: 'enviada', position: 'Bodeguero/a', expires_on: '2030-01-05', path: '/oferta/' + OTOK } }), /Tienes una carta oferta/i, /responde antes del 5 de enero/, 'Ver y responder la carta oferta'],
      ['contratada', st('contratado', 5, { offer: { status: 'aceptada', position: 'Bodeguero/a', path: '/oferta/' + OTOK } }), /Quedaste seleccionado/, /Seleccionado\/a/, 'Ver mi carta oferta'],
      ['descartada (opción A)', st('descartado', 5), /Nova Retail decidió avanzar con otras personas/, /Proceso cerrado/, null],
    ]
    for (const [name, data, re1, re2, cta] of cases) {
      const { ctx, p } = await page({ public_ext_status: data })
      await go(p, '/proceso/' + STK)
      const t = await p.locator('body').innerText(); if (name === 'entrevista propuesta' || name === 'descartada (opción A)') await snap(p, label, 'p_' + name.split(' ')[0])
      out.push(`[${label}] ${name}: mensaje y etapa correctos: ` + (re1.test(t) && re2.test(t) && /Bodeguero\/a/.test(t) && /Nova Retail/.test(t)))
      out.push(`[${label}] ${name}: etapa actual marcada (${data.step} de 5): ` + (await p.locator('li[aria-current="step"]').count() === 1 && (await p.locator('ol li').last().getAttribute('aria-current') === 'step' || data.step < 5) && (data.stage !== 'descartado' || await p.locator('ol li').count() === 2)
        && (!data.interview || data.offer || /Entrevista/.test(await p.locator('li[aria-current="step"]').innerText()))))
      if (cta) { const l = p.getByRole('link', { name: cta }); out.push(`[${label}] ${name}: botón «${cta}» lleva a su página: ` + (await l.count() === 1 && /\/(entrevista|oferta)\//.test(await l.getAttribute('href')))) }
      if (label === 'celular') out.push(`[${label}] ${name}: no se desborda a 390 px: ` + ((await p.evaluate(() => document.documentElement.scrollWidth)) <= 390))
      await ctx.close()
    }
    { const { ctx, p } = await page({ public_ext_status: null }); await go(p, '/proceso/' + STK)
      out.push(`[${label}] enlace inválido: «Este enlace no es válido»: ` + /Este enlace no es válido/.test(await p.locator('body').innerText())); await ctx.close() }
    // Desde la entrevista y la carta: «Ver todo mi proceso»
    { const { ctx, p, calls } = await page({ public_ext_interview: { company: 'Nova Retail', job_title: 'Bodeguero/a', candidate_name: 'Ana', status: 'propuesta', starts_at: START, ends_at: END, mode: 'online', meeting_url: '', address: '', comuna: '', notes: '' }, public_ext_status_path: '/proceso/' + STK })
      await go(p, '/entrevista/' + TOK)
      const l = p.getByRole('link', { name: /Ver todo mi proceso/ })
      out.push(`[${label}] la página de la entrevista enlaza a «Ver todo mi proceso»: ` + (await l.count() === 1 && (await l.getAttribute('href')) === '/proceso/' + STK && calls.some(([n, b]) => n === 'public_ext_status_path' && b.includes('entrevista'))))
      await ctx.close() }
    { const { ctx, p } = await page({ public_ext_offer: pubOffer('enviada'), public_ext_status_path: '/proceso/' + STK })
      await go(p, '/oferta/' + OTOK)
      out.push(`[${label}] la página de la carta enlaza a «Ver todo mi proceso»: ` + ((await p.getByRole('link', { name: /Ver todo mi proceso/ }).getAttribute('href')) === '/proceso/' + STK))
      await ctx.close() }
    // Empresa: compartir y cambiar el enlace desde la ficha
    { const calls = []
      const ctx = await ctxFor(b, device, { logged: true, calls, rpc: co({ external_detail: { ...detail, external: { ...external, status_token: STK } }, ext_offers_for: [], ext_status_rotate: '/proceso/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' }) })
      const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message))
      await go(p, `/vacantes/${JOB}/externo/${EID}`)
      const card = p.locator('[data-testid="ext-status"]'); await card.scrollIntoViewIfNeeded(); await snap(p, label, 'p_ficha')
      const wa = await card.getByRole('link', { name: 'Enviar por WhatsApp' }).getAttribute('href')
      out.push(`[${label}] ficha: «Estado del proceso» con WhatsApp al teléfono y el enlace personal: ` + (wa.startsWith('https://wa.me/56911112222?') && decodeURIComponent(wa).includes('/proceso/' + STK)))
      await card.getByRole('button', { name: 'Copiar enlace' }).click(); await p.waitForTimeout(200)
      out.push(`[${label}] ficha: «Copiar enlace» copia el enlace personal: ` + (await p.evaluate(() => navigator.clipboard.readText().catch(() => ''))).endsWith('/proceso/' + STK))
      await card.getByRole('button', { name: 'Cambiar enlace' }).click()
      out.push(`[${label}] ficha: «Cambiar enlace» pide confirmar y explica que el anterior dejará de funcionar: ` + /dejará de funcionar/.test(await card.innerText()))
      await card.getByRole('button', { name: 'Cambiar enlace' }).last().click(); await p.waitForTimeout(500)
      out.push(`[${label}] ficha: al confirmar, comparte el enlace nuevo: ` + (calls.some(([n]) => n === 'ext_status_rotate') && decodeURIComponent(await card.getByRole('link', { name: 'Enviar por WhatsApp' }).getAttribute('href')).includes('aaaaaaaa-aaaa')))
      await ctx.close() }
    // Una persona del equipo que solo evalúa no ve el bloque para compartir
    { const calls = []
      const ctx = await ctxFor(b, device, { logged: true, calls, rpc: co({ external_detail: { ...detail, can_manage: false, external: { ...external, status_token: STK } }, ext_offers_for: [] }) })
      const p = await ctx.newPage(); await go(p, `/vacantes/${JOB}/externo/${EID}`)
      out.push(`[${label}] ficha: quien solo evalúa no ve «Estado del proceso»: ` + (await p.locator('[data-testid="ext-status"]').count() === 0)); await ctx.close() }
  }
  out.push('errores JS: ' + (errs.length ? errs.slice(0, 3).join(' | ') : 'none'))
  console.log(out.join('\n')); await b.close()
})()
