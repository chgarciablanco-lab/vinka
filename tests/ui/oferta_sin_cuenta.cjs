// Oferta sin cuenta (datos simulados): la empresa envía la carta desde la ficha del postulante externo, ve el correo de
// demostración y comparte el enlace; la persona ve la carta y la acepta o la rechaza desde su enlace, sin cuenta.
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

;(async () => {
  const b = await chromium.launch(); const out = []; const errs = []
  for (const [label, device] of [['celular', devices['iPhone 13']], ['escritorio', { viewport: { width: 1366, height: 860 } }]]) {
    const go = async (p, path) => { await p.goto(BASE + path, { waitUntil: 'networkidle' }); await p.waitForTimeout(700); await p.evaluate(() => document.getElementById('splash')?.remove()) }

    // 1) Empresa: «Enviar carta oferta» abre el formulario de siempre; al enviar va por el enlace personal y muestra el correo de demostración
    { const calls = []; let state = []
      const ctx = await ctxFor(b, device, { logged: true, calls, rpc: co({ ext_offers_for: () => state, ext_offer_send: () => { state = [offerRow('enviada')]; return { id: OID, status: 'enviada', path: '/oferta/' + OTOK, mail_id: 'mo', replaced: false } } }) })
      const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message))
      await go(p, `/vacantes/${JOB}/externo/${EID}`)
      const t0 = await p.locator('[data-testid="ext-offer"]').innerText(); await snap(p, label, 'o1_ficha')
      out.push(`[${label}] ficha sin cuenta: tarjeta «Carta oferta · Sin cuenta en VINKA» con «Enviar carta oferta»: ` + (/Sin cuenta en VINKA/.test(t0) && /Enviar carta oferta/.test(t0)))
      await p.getByRole('button', { name: 'Enviar carta oferta' }).click(); await p.waitForTimeout(500)
      await p.getByLabel('Cargo', { exact: true }).fill('Bodeguero/a')
      const signer = p.getByLabel('Firma: nombre'); if (await signer.count()) await signer.fill('Olga Dueña')
      const st = p.getByLabel('Firma: cargo'); if (await st.count()) await st.fill('Gerenta')
      await snap(p, label, 'o2_formulario')
      await p.getByRole('button', { name: 'Enviar carta oferta' }).last().click(); await p.waitForTimeout(900)
      const sent = calls.find((c) => c[0] === 'ext_offer_send'); const body = sent ? JSON.parse(sent[1]) : {}
      const sh = await p.locator('body').innerText(); await snap(p, label, 'o3_correo')
      out.push(`[${label}] envía la carta al postulante sin cuenta (cargo y firma) y abre el correo de demostración con el enlace: ` + (!!sent && body.p_external === EID && body.p.position === 'Bodeguero/a' && body.p.letter.signer_title === 'Gerenta'
        && /Correo de demostración: no se envió/.test(sh) && sh.includes('/oferta/' + OTOK)))
      await ctx.close() }

    // 2) Empresa: carta enviada → WhatsApp con el enlace, ver carta, retirar; carta por aprobar → aprobar
    { const calls = []
      let ctx = await ctxFor(b, device, { logged: true, calls, rpc: co({ ext_offers_for: [offerRow('enviada')], ext_offer_withdraw: 'mw' }) }); let p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message))
      await go(p, `/vacantes/${JOB}/externo/${EID}`)
      const wa = await p.locator('[data-testid="ext-offer"] a', { hasText: 'Enviar por WhatsApp' }).getAttribute('href')
      await p.locator('[data-testid="ext-offer"]').scrollIntoViewIfNeeded(); await snap(p, label, 'o4_ficha_enviada')
      await p.getByRole('button', { name: 'Ver carta' }).click(); await p.waitForTimeout(400)
      const letter = await p.locator('body').innerText()
      out.push(`[${label}] carta enviada: WhatsApp con el enlace y «Ver carta» muestra la carta formal: ` + (wa.startsWith('https://wa.me/56911112222?text=') && decodeURIComponent(wa).includes('/oferta/' + OTOK) && /Bodeguero\/a/.test(letter) && /Olga Dueña/.test(letter) && /650\.000/.test(letter)))
      await p.keyboard.press('Escape'); await p.locator('[aria-label="Cerrar"]').first().click().catch(() => {}); await p.waitForTimeout(300)
      await p.locator('[data-testid="ext-offer"]').getByRole('button', { name: 'Retirar' }).click(); await p.waitForTimeout(500)
      out.push(`[${label}] «Retirar» llama a la base con la carta correcta: ` + calls.some((c) => c[0] === 'ext_offer_withdraw' && JSON.parse(c[1]).p_id === OID))
      await ctx.close()
      ctx = await ctxFor(b, device, { logged: true, calls, rpc: co({ ext_offers_for: [offerRow('por_aprobar', { can_approve: true, mails: [], path: null })], ext_offer_approve: { status: 'enviada' } }) }); p = await ctx.newPage()
      await go(p, `/vacantes/${JOB}/externo/${EID}`)
      const t = await p.locator('[data-testid="ext-offer"]').innerText()
      await p.getByRole('button', { name: 'Aprobar y enviar' }).click(); await p.waitForTimeout(500)
      out.push(`[${label}] por aprobar: lo indica, sin WhatsApp, y «Aprobar y enviar» aprueba: ` + (/Por aprobar/.test(t) && /Se enviará cuando un administrador la apruebe/.test(t) && !/Enviar por WhatsApp/.test(t) && calls.some((c) => c[0] === 'ext_offer_approve' && JSON.parse(c[1]).p_approve === true)))
      await ctx.close() }

    // 3) Persona sin cuenta: ve la carta, la acepta; o no la acepta con comentario
    { const calls = []; let st = 'enviada'
      const ctx = await ctxFor(b, device, { logged: false, calls, rpc: { public_ext_offer: () => pubOffer(st, st === 'enviada'), public_ext_offer_respond: (q) => { st = q.p_accept ? 'aceptada' : 'rechazada'; return st } } })
      const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message))
      await go(p, '/oferta/' + OTOK); if (SHOTS && label === 'celular') await p.screenshot({ path: `${SHOTS}/o5_enlace_persona.png`, fullPage: true })
      const t = await p.locator('body').innerText()
      out.push(`[${label}] enlace sin cuenta: carta completa con empresa, cargo, renta y firma, y botones para responder, sin pedir ingresar: ` + (/Hola Ana, Nova Retail te envió una carta oferta/.test(t) && /CARTA OFERTA/i.test(t) && /650\.000/.test(t) && /Olga Dueña/.test(t)
        && await p.getByRole('button', { name: 'Aceptar oferta' }).count() === 1 && await p.getByRole('button', { name: 'No aceptar' }).count() === 1 && !/Iniciar sesión|Contraseña/.test(t)))
      await p.getByRole('button', { name: 'Aceptar oferta' }).click(); await p.waitForTimeout(700)
      const t2 = await p.locator('body').innerText(); await snap(p, label, 'o6_acepto')
      out.push(`[${label}] acepta: envía la respuesta y muestra «¡Aceptaste esta oferta!» sin botones: ` + (calls.some((c) => c[0] === 'public_ext_offer_respond' && JSON.parse(c[1]).p_accept === true) && /¡Aceptaste esta oferta!/.test(t2) && await p.getByRole('button', { name: 'Aceptar oferta' }).count() === 0))
      st = 'enviada'; await go(p, '/oferta/' + OTOK)
      await p.getByRole('button', { name: 'No aceptar' }).click(); await p.waitForTimeout(300)
      await p.getByLabel('¿Quieres contarle algo a la empresa? (opcional)').fill('Acepté otra oferta'); await p.getByRole('button', { name: 'Confirmar que no acepto' }).click(); await p.waitForTimeout(700)
      out.push(`[${label}] no acepta con comentario: lo envía y muestra la confirmación: ` + (calls.some((c) => c[0] === 'public_ext_offer_respond' && JSON.parse(c[1]).p_accept === false && JSON.parse(c[1]).p_note === 'Acepté otra oferta') && /No aceptaste esta oferta/.test(await p.locator('body').innerText())))
      if (label === 'celular') out.push(`[${label}] la carta no se desborda a 390 px: ` + ((await p.evaluate(() => document.documentElement.scrollWidth)) <= 390))
      await ctx.close() }

    // 4) Vencida, retirada e inválida: mensajes claros y sin botones para aceptar
    { const calls = []
      for (const [st, re] of [['vencida', /Esta oferta venció/], ['retirada', /Nova Retail retiró esta oferta/]]) {
        const ctx = await ctxFor(b, device, { logged: false, calls, rpc: { public_ext_offer: pubOffer(st, false) } }); const p = await ctx.newPage()
        await go(p, '/oferta/' + OTOK)
        out.push(`[${label}] ${st}: mensaje claro y sin «Aceptar oferta»: ` + (re.test(await p.locator('body').innerText()) && await p.getByRole('button', { name: 'Aceptar oferta' }).count() === 0))
        await ctx.close()
      }
      const ctx = await ctxFor(b, device, { logged: false, calls, rpc: { public_ext_offer: null } }); const p = await ctx.newPage()
      await go(p, '/oferta/' + OTOK)
      out.push(`[${label}] enlace inválido: «Este enlace no es válido»: ` + /Este enlace no es válido/.test(await p.locator('body').innerText()))
      await ctx.close() }
  }
  out.push('errores JS: ' + (errs.length ? errs.slice(0, 3).join(' | ') : 'none'))
  console.log(out.join('\n')); await b.close()
})()
