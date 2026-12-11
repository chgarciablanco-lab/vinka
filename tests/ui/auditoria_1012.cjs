// Auditoría 10-12 (datos simulados en el navegador): oferta aceptada ≠ contratación, estado real de los correos,
// falla de carga ≠ vacante inexistente, y bandeja de avisos sincronizada con la campana.
const { BASE } = require('./_config.cjs')
const { chromium, devices } = require('playwright')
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

const OID = '66666666-6666-6666-6666-666666666666', OTOK = '55555555-5555-5555-5555-555555555555'
const offerRow = (status, extra = {}) => ({ id: OID, external_id: EID, company_id: CO, job_id: JOB, position: 'Bodeguero/a', salary: 650000, salary_type: 'liquido', start_date: '2030-01-15', contract: 'Indefinido', schedule: 'Completa', location: 'Talca', benefits: 'Colación', message: '', expires_on: '2030-01-05', letter: { signer_name: 'Olga Dueña', signer_title: 'Gerenta' }, status, response_note: '', responded_at: null, created_at: new Date().toISOString(), sent_at: new Date().toISOString(), expired: false, path: '/oferta/' + OTOK, sender: 'Olga Dueña', can_approve: false,
  mails: [{ id: 'mo', kind: 'ext_offer_sent', to_email: 'ana@example.com', to_name: 'Ana María Externa', subject: 'Nova Retail te envió una carta oferta: Bodeguero/a', body: 'Hola Ana,\n\nNova Retail quiere ofrecerte el cargo de Bodeguero/a.\n\nRenta mensual: $650.000 líquido', link_path: '/oferta/' + OTOK, status: 'simulado', created_at: new Date().toISOString() }], ...extra })
const pubOffer = (status, can = true) => ({ offer: { id: OID, position: 'Bodeguero/a', salary: 650000, salary_type: 'liquido', start_date: '2030-01-15', contract: 'Indefinido', schedule: 'Completa', location: 'Talca', benefits: 'Colación', message: '', expires_on: '2030-01-05', letter: { signer_name: 'Olga Dueña', signer_title: 'Gerenta' }, status, response_note: '', responded_at: null, created_at: new Date().toISOString() },
  company: { display_name: 'Nova Retail', legal_name: 'Nova Retail SpA', rut: '76.111.222-8', comuna: 'Talca', region: 'Maule', website: '', logo_path: null }, candidate: { name: 'Ana María Externa' }, job_title: 'Bodeguero/a', sender: 'Olga Dueña', can_respond: can })
const co = (extra) => ({ my_onboarding: hidden, my_companies: [{ company_id: CO, role: 'owner', inherited: false, companies: company }], external_detail: detail, ext_interviews_for: [], company_agenda: [], ...extra })
const PUBJOB = { job: { id: JOB, title: 'Bodeguero/a', description: 'Recepción y despacho de mercadería.', requirements: [], comuna: 'Talca', modality: 'presencial', schedule: 'completa', contract: 'indefinido', created_at: '2026-12-01T12:00:00Z' }, company: { display_name: 'Nova Retail', slug: 'nova' } }
const RECENT = [{ id: JOB, title: 'Bodeguero/a', company: 'Nova Retail', comuna: 'Talca', modality: 'presencial' }]

// rpc: valor, función o { __http: 503 } para simular una falla del servidor. tables: respuestas por tabla (función de la URL).
async function ctxFor(b, device, { logged, rpc, calls, tables = {} }) {
  const ctx = await b.newContext(device)
  await ctx.addInitScript(([uid, co, logged]) => {
    localStorage.setItem('vinka-splash', '1'); sessionStorage.setItem('vinka-splash-seen', '1')
    if (logged) { localStorage.setItem('sb-jifhlhbntcfnvmcpbexo-auth-token', JSON.stringify({ access_token: 'x.eyJzdWIiOiIxIn0.x', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: uid, email: 't@example.com', aud: 'authenticated' } })); localStorage.setItem('vinka-company', co) }
  }, [UID, CO, logged])
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort())
  await ctx.route(/supabase\.co/, async (route) => {
    const r = route.request(); const url = new URL(r.url()); const path = url.pathname
    const send = (x, status = 200, headers = {}) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range', ...headers }, body: JSON.stringify(x) })
    if (path.startsWith('/auth/v1/user')) return logged ? send({ id: UID, email: 't@example.com', aud: 'authenticated' }) : send({}, 401)
    if (path.startsWith('/auth/') || path.startsWith('/storage/')) return send({})
    const name = path.startsWith('/rest/v1/rpc/') && path.split('/').pop()
    if (name) {
      calls.push([name, r.postData() || ''])
      let v = rpc[name]; if (typeof v === 'function') v = v(JSON.parse(r.postData() || '{}'))
      if (v && v.__http) return send({ message: 'Service Unavailable' }, v.__http)
      if (v && v.__error) return send({ message: v.__error }, 400)
      return send(v !== undefined ? v : name.startsWith('my_') || name.endsWith('s') ? [] : null)
    }
    const t = path.split('/').pop()
    if (tables[t]) { const res = tables[t](url, r); return send(res.body, res.status || 200, res.headers || {}) }
    if (t === 'profiles') return send(logged ? [{ id: UID, role: 'company', first_name: 'Nova', last_name: 'R', email_notifications: true }] : [])
    return send([])
  })
  return ctx
}
const go = async (p, path) => { await p.goto(BASE + path, { waitUntil: 'networkidle' }); await p.waitForTimeout(600); await p.evaluate(() => document.getElementById('splash')?.remove()) }

;(async () => {
  const b = await chromium.launch(); const out = []; const errs = []
  const watch = (p) => p.on('pageerror', (e) => errs.push(e.message))
  for (const [label, device] of [['celular', devices['iPhone 13']], ['escritorio', { viewport: { width: 1366, height: 860 } }]]) {
    // ---- Hallazgo 1: oferta aceptada ≠ contratación ----
    { const calls = []
      const ctx = await ctxFor(b, device, { logged: true, calls, rpc: co({ external_detail: { ...detail, external: { ...external, stage: 'oferta', col: 'oferta' } }, ext_offers_for: [offerRow('aceptada', { responded_at: new Date().toISOString() })] }) })
      const p = await ctx.newPage(); watch(p); await go(p, `/vacantes/${JOB}/externo/${EID}`)
      const t = await p.locator('body').innerText()
      out.push(`[${label}] 1 ficha: oferta aceptada pero aún no contratada (lo dice y ofrece confirmar): ` + (/aceptó la oferta/.test(t) && /Aún no figura como contratado/.test(t) && !/Contratado\/a ·/.test(t)))
      await p.getByRole('button', { name: 'Confirmar contratación' }).click()
      out.push(`[${label}] 1 confirmar pide una segunda confirmación: ` + /ingresó o firmó contrato/.test(await p.locator('body').innerText()))
      await p.getByRole('button', { name: 'Sí, confirmar' }).click(); await p.waitForTimeout(500)
      out.push(`[${label}] 1 al confirmar, cambia la etapa a Contratado/a (acción explícita): ` + calls.some(([n, bd]) => n === 'pipeline_move' && /"p_stage":"contratado"/.test(bd) && /"p_kind":"externo"/.test(bd)))
      await ctx.close() }
    { const calls = []
      const card = { kind: 'externo', id: EID, candidate_id: null, match_id: null, stage: 'oferta', since: new Date().toISOString(), name: 'Ana María Externa', headline: 'Bodeguera', comuna: '', knocked_out: false, answered: false, source: 'Importación', saved: false, eval_avg: null, eval_n: 0, eval_yes: 0, fit: null, tags: [], next_interview: null, offer_accepted: true }
      const ctx = await ctxFor(b, device, { logged: true, calls, rpc: co({ job_pipeline: { job: { id: JOB, title: 'Bodeguero/a', status: 'published', questions: [], company_id: CO }, can_manage: true, cards: [card], counts: {} } }) })
      const p = await ctx.newPage(); watch(p); await go(p, `/vacantes/${JOB}/proceso`)
      if (label === 'celular') { const tab = p.getByRole('button', { name: /^Oferta/ }).first(); if (await tab.count()) await tab.click() }
      out.push(`[${label}] 1 tablero: la tarjeta dice «Oferta aceptada · confirmar ingreso»: ` + (await p.getByText('Oferta aceptada · confirmar ingreso').count() > 0))
      await ctx.close() }
    { const calls = []
      const ctx = await ctxFor(b, device, { logged: false, calls, rpc: { public_ext_status: { first_name: 'Ana', company: { display_name: 'Nova Retail' }, job_title: 'Bodeguero/a', stage: 'oferta', step: 4, since: '2026-12-01T12:00:00Z', interview: null, offer: { status: 'aceptada', position: 'Bodeguero/a', path: '/oferta/' + OTOK } } } })
      const p = await ctx.newPage(); watch(p); await go(p, '/proceso/' + TOK)
      const t = await p.locator('body').innerText()
      out.push(`[${label}] 1 «Tu proceso»: «Aceptaste la oferta» y etapa «Oferta aceptada», sin decir contratado/a: ` + (/Aceptaste la oferta/.test(t) && /Oferta aceptada/.test(t) && !/Quedaste seleccionado/.test(t)))
      await ctx.close() }

    // ---- Hallazgo 2: la ficha muestra el resultado real del correo ----
    for (const [st, re] of [['demo', /buzón de prueba de VINKA, no a Ana/], ['enviado', /Correo enviado a Ana/], ['simulado', /Correo simulado/], ['error_proveedor', /No se pudo enviar/], ['sin_configurar', /no está configurado/], ['pendiente', /Enviando el correo/]]) {
      const calls = []
      const iv = ivRow('propuesta'); iv.mails = iv.mails.map((m) => ({ ...m, delivery_status: st }))
      const ctx = await ctxFor(b, device, { logged: true, calls, rpc: co({ ext_interviews_for: [iv], ext_offers_for: [] }) })
      const p = await ctx.newPage(); watch(p); await go(p, `/vacantes/${JOB}/externo/${EID}`)
      await p.getByRole('button', { name: /Ver correo|^Correo$/ }).first().click(); await p.waitForTimeout(300)
      const note = p.locator('[data-testid="delivery-note"]')
      out.push(`[${label}] 2 correo «${st}»: el aviso dice lo que realmente pasó: ` + ((await note.getAttribute('data-status')) === st && re.test(await note.innerText()) && !/no se envió\. VINKA aún no envía/.test(await p.locator('body').innerText())))
      if (st === 'demo') out.push(`[${label}] 2 se conserva compartir por WhatsApp o copiar el enlace: ` + (await p.getByRole('link', { name: 'Enviar por WhatsApp' }).count() > 0 && await p.getByRole('button', { name: /Copiar enlace/ }).count() > 0))
      await ctx.close()
    }

    // ---- Hallazgo 3: falla de carga ≠ sin vacantes / vacante cerrada ----
    { let fail = true; const calls = []
      const ctx = await ctxFor(b, device, { logged: false, calls, rpc: { public_recent_jobs: () => (fail ? { __http: 503 } : RECENT), public_featured_jobs: () => (fail ? { __http: 503 } : []) } })
      const p = await ctx.newPage(); watch(p); await go(p, '/portada/empleo')
      const t = await p.locator('#vacantes').innerText()
      out.push(`[${label}] 3 portada con 503: muestra el error con «Reintentar» (no «no hay vacantes»): ` + (/No pudimos cargar las vacantes/.test(t) && !/no hay vacantes publicadas/.test(t)))
      fail = false; await p.getByRole('button', { name: 'Reintentar' }).click(); await p.waitForTimeout(800)
      out.push(`[${label}] 3 «Reintentar» recupera las vacantes: ` + /Bodeguero\/a/.test(await p.locator('#vacantes').innerText()))
      await ctx.close() }
    { const calls = []
      const ctx = await ctxFor(b, device, { logged: false, calls, rpc: { public_recent_jobs: { __http: 503 }, public_featured_jobs: RECENT } })
      const p = await ctx.newPage(); watch(p); await go(p, '/portada/empleo')
      out.push(`[${label}] 3 si falla la lista reciente, se usan las destacadas: ` + /Bodeguero\/a/.test(await p.locator('#vacantes').innerText()))
      await ctx.close() }
    { const calls = []
      const ctx = await ctxFor(b, device, { logged: false, calls, rpc: { public_recent_jobs: [], public_featured_jobs: [] } })
      const p = await ctx.newPage(); watch(p); await go(p, '/portada/empleo')
      out.push(`[${label}] 3 sin vacantes de verdad: «Por ahora no hay vacantes publicadas»: ` + /no hay vacantes publicadas/.test(await p.locator('#vacantes').innerText()))
      await ctx.close() }
    { let fail = true; const calls = []
      const ctx = await ctxFor(b, device, { logged: false, calls, rpc: { public_job: () => (fail ? { __http: 503 } : PUBJOB) } })
      const p = await ctx.newPage(); watch(p); await go(p, '/empleo/' + JOB)
      const t = await p.locator('body').innerText()
      out.push(`[${label}] 3 detalle con 503: error con «Reintentar» (no «no está disponible»): ` + (/No pudimos cargar esta vacante/.test(t) && !/no está disponible/.test(t)))
      fail = false; await p.getByRole('button', { name: 'Reintentar' }).click(); await p.waitForTimeout(800)
      out.push(`[${label}] 3 «Reintentar» muestra la vacante: ` + (await p.getByRole('heading', { name: 'Bodeguero/a' }).count() > 0 || /Recepción y despacho/.test(await p.locator('body').innerText())))
      if (label === 'celular') out.push(`[${label}] 3 sin desborde a 390 px: ` + ((await p.evaluate(() => document.documentElement.scrollWidth)) <= 390))
      await ctx.close() }
    { const calls = []
      const ctx = await ctxFor(b, device, { logged: false, calls, rpc: { public_job: null } })
      const p = await ctx.newPage(); watch(p); await go(p, '/empleo/' + JOB)
      out.push(`[${label}] 3 vacante realmente cerrada: conserva «Esta vacante no está disponible»: ` + /Esta vacante no está disponible/.test(await p.locator('body').innerText()))
      await ctx.close() }

    // ---- Hallazgo 4: bandeja de avisos con más de 60 y contador real ----
    for (const failMark of [false, true]) {
      const calls = []; let all = Array.from({ length: 70 }, (_, i) => ({ id: `n${String(i).padStart(3, '0')}`, user_id: UID, kind: 'stage_entrevista', title: `Aviso ${i + 1}`, body: 'Cuerpo', url: '/', read_at: null, created_at: new Date(Date.now() - i * 60000).toISOString() }))
      const tables = { notifications: (url, r) => {
        const unread = all.filter((x) => !x.read_at).length
        if (r.method() === 'HEAD' || url.searchParams.get('read_at')) return { body: [], headers: { 'content-range': `*/${unread}` } }
        const off = +(url.searchParams.get('offset') || 0), lim = +(url.searchParams.get('limit') || 1000)
        return { body: all.slice(off, off + lim) }
      } }
      const ctx = await ctxFor(b, device, { logged: true, calls, tables, rpc: { ...co({}), mark_all_notices_read: () => { if (failMark) return { __error: 'sin conexión' }; all = all.map((x) => ({ ...x, read_at: new Date().toISOString() })); return 70 } } })
      const p = await ctx.newPage(); watch(p); await go(p, '/avisos')
      const btn = p.getByRole('button', { name: /Marcar todos como leídos/ })
      if (!failMark) {
        out.push(`[${label}] 4 con 70 pendientes: la acción usa el contador real (70), no solo la primera página: ` + ((await btn.innerText()).includes('(70)') && (await p.locator('[aria-label="Sin leer"]').count()) === 60))
        await p.getByRole('button', { name: 'Ver avisos anteriores' }).click(); await p.waitForTimeout(500)
        out.push(`[${label}] 4 «Ver avisos anteriores» carga los 10 que quedaban fuera: ` + ((await p.locator('[aria-label="Sin leer"]').count()) === 70 && await p.getByRole('button', { name: 'Ver avisos anteriores' }).count() === 0))
        await btn.click(); await p.waitForTimeout(500)
        out.push(`[${label}] 4 marcar todos usa la acción completa y deja la bandeja sin pendientes: ` + (calls.some(([n]) => n === 'mark_all_notices_read') && await p.locator('[aria-label="Sin leer"]').count() === 0 && await btn.count() === 0))
      } else {
        await btn.click(); await p.waitForTimeout(500)
        out.push(`[${label}] 4 si falla marcar todos, se informa y no se marcan en pantalla: ` + (/No se pudieron marcar los avisos como leídos/.test(await p.locator('body').innerText()) && (await p.locator('[aria-label="Sin leer"]').count()) === 60))
      }
      await ctx.close()
    }
  }
  out.push('errores JS: ' + (errs.length ? errs.slice(0, 3).join(' | ') : 'none'))
  console.log(out.join('\n')); await b.close()
})()
