// Entrevista sin cuenta (datos simulados): la empresa propone desde la ficha del postulante externo, ve el correo de
// demostración y comparte el enlace; la persona confirma o pide otro horario desde su enlace, sin cuenta; la Agenda la muestra.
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

;(async () => {
  const b = await chromium.launch(); const out = []; const errs = []
  for (const [label, device] of [['celular', devices['iPhone 13']], ['escritorio', { viewport: { width: 1366, height: 860 } }]]) {
    const go = async (p, path) => { await p.goto(BASE + path, { waitUntil: 'networkidle' }); await p.waitForTimeout(700); await p.evaluate(() => document.getElementById('splash')?.remove()) }

    // 1) Empresa: ficha sin entrevista → «Proponer entrevista» → formulario → se genera y se muestra el correo de demostración
    { const calls = []; let state = []
      const ctx = await ctxFor(b, device, { logged: true, calls, rpc: { my_onboarding: hidden, my_companies: [{ company_id: CO, role: 'owner', inherited: false, companies: company }], external_detail: detail,
        ext_interviews_for: () => state, company_agenda: [], ext_interview_propose: () => { state = [ivRow('propuesta')]; return { id: IV, path: '/entrevista/' + TOK, mail_id: 'm1', replaced: false } } } })
      const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message))
      await go(p, `/vacantes/${JOB}/externo/${EID}`)
      const t0 = await p.locator('[data-testid="ext-interview"]').innerText(); await snap(p, label, '1_ficha_sin_entrevista')
      out.push(`[${label}] ficha sin cuenta: tarjeta «Entrevista · Sin cuenta en VINKA» con «Proponer entrevista»: ` + (/Sin cuenta en VINKA/.test(t0) && /Proponer entrevista/.test(t0)))
      await p.getByRole('button', { name: 'Proponer entrevista' }).click(); await p.waitForTimeout(400)
      await p.getByLabel('Día y hora (Chile)').fill(START.slice(0, 10) + 'T10:00')
      await p.getByLabel('Enlace de la reunión (opcional)').fill('https://meet.example.com/xyz')
      await p.getByLabel('Nota para la persona (opcional)').fill('Trae tu carnet'); await snap(p, label, '2_proponer')
      await p.getByRole('button', { name: 'Proponer y generar enlace' }).click(); await p.waitForTimeout(900)
      const sent = calls.find((c) => c[0] === 'ext_interview_propose'); const body = sent ? JSON.parse(sent[1]) : {}
      const sheet = await p.locator('body').innerText(); await snap(p, label, '3_correo_demo')
      out.push(`[${label}] propone con hora de Chile, modalidad, enlace y nota: ` + (!!sent && body.p_external === EID && body.p.mode === 'online' && body.p.meeting_url === 'https://meet.example.com/xyz' && body.p.notes === 'Trae tu carnet' && body.p.minutes === 30 && new Date(body.p.starts_at).getUTCHours() === 13))
      out.push(`[${label}] tras proponer abre el «Correo de demostración: no se envió» con destinatario, asunto, texto y enlace personal: ` + (/Correo de demostración: no se envió/.test(sheet) && /Para: Ana María Externa <ana@example\.com>/.test(sheet) && /Nova Retail te propone una entrevista para Bodeguero\/a/.test(sheet) && sheet.includes('/entrevista/' + TOK)))
      const wa = await p.locator('a', { hasText: 'Enviar por WhatsApp' }).first().getAttribute('href')
      if (SHOTS && label === 'celular') { await p.keyboard.press('Escape'); await p.locator('[aria-label="Cerrar"]').first().click().catch(() => {}); await p.waitForTimeout(400); await p.locator('[data-testid="ext-interview"]').scrollIntoViewIfNeeded(); await snap(p, label, '4_ficha_propuesta') }
      out.push(`[${label}] «Enviar por WhatsApp» va al número de la persona con el mensaje y el enlace: ` + (wa.startsWith('https://wa.me/56911112222?text=') && decodeURIComponent(wa).includes('/entrevista/' + TOK) && decodeURIComponent(wa).includes('Hola Ana, te escribo de Nova Retail')))
      await ctx.close() }

    // 2) Empresa: la persona pidió otro horario → aviso con su comentario y «Proponer otro horario»; validación con mensaje claro
    { const calls = []
      const ctx = await ctxFor(b, device, { logged: true, calls, rpc: { my_onboarding: hidden, my_companies: [{ company_id: CO, role: 'owner', inherited: false, companies: company }], external_detail: detail,
        ext_interviews_for: [ivRow('pide_otro', { candidate_note: 'Puedo en la tarde' })], company_agenda: [], ext_interview_propose: { __error: 'Elige un horario con al menos 15 minutos de anticipación.' } } })
      const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message))
      await go(p, `/vacantes/${JOB}/externo/${EID}`)
      const t = await p.locator('[data-testid="ext-interview"]').innerText(); await p.locator('[data-testid="ext-interview"]').scrollIntoViewIfNeeded(); await snap(p, label, '8_ficha_pide_otro')
      out.push(`[${label}] pidió otro horario: estado, comentario y «Proponer otro horario», sin botón de WhatsApp: ` + (/Pidió otro horario/.test(t) && /Puedo en la tarde/.test(t) && /Proponer otro horario/.test(t) && !/Enviar por WhatsApp/.test(t)))
      await p.getByRole('button', { name: 'Proponer otro horario' }).click(); await p.waitForTimeout(300)
      const sh = await p.locator('body').innerText()
      await p.getByLabel('Día y hora (Chile)').fill(START.slice(0, 10) + 'T10:00'); await p.getByRole('button', { name: 'Proponer y generar enlace' }).click(); await p.waitForTimeout(600)
      out.push(`[${label}] reprogramar avisa que el horario anterior se cancela y muestra el error de la base: ` + (/El horario anterior se cancelará/.test(sh) && /al menos 15 minutos de anticipación/.test(await p.locator('body').innerText())))
      await ctx.close() }

    // 3) Persona SIN cuenta abre su enlace: ve empresa, cargo, día, lugar y nota; confirma; luego ve la confirmación
    { const calls = []; let st = 'propuesta'
      const pub = () => ({ first_name: 'Ana', company: 'Nova Retail', job_title: 'Bodeguero/a', starts_at: START, ends_at: END, mode: 'online', meeting_url: 'https://meet.example.com/xyz', address: '', comuna: '', notes: 'Trae tu carnet', status: st, candidate_note: '', cancel_reason: '', can_respond: true })
      const ctx = await ctxFor(b, device, { logged: false, calls, rpc: { public_ext_interview: pub, public_ext_interview_respond: (q) => { st = q.p_action === 'confirmar' ? 'confirmada' : 'pide_otro'; return st } } })
      const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message))
      await go(p, '/entrevista/' + TOK); if (SHOTS && label === 'celular') await p.screenshot({ path: `${SHOTS}/5_enlace_persona.png`, fullPage: true })
      const t = await p.locator('body').innerText()
      out.push(`[${label}] enlace sin cuenta: «Nova Retail te propone una entrevista», cargo, horario de Chile, nota y botones, sin pedir ingresar: ` + (/Hola, Ana/.test(t) && /Nova Retail te propone una entrevista/.test(t) && /Bodeguero\/a/.test(t) && /hora de Chile/.test(t) && /Trae tu carnet/.test(t)
        && await p.getByRole('button', { name: 'Confirmar entrevista' }).count() === 1 && /No necesitas crear una cuenta/.test(t) && !/Ingresar|Iniciar sesión|Contraseña/.test(t)))
      const ics = await p.locator('a[download="entrevista-vinka.ics"]').getAttribute('href')
      out.push(`[${label}] puede agregarla al calendario del teléfono y a Google Calendar: ` + (ics.startsWith('data:text/calendar') && decodeURIComponent(ics).includes('Entrevista con Nova Retail') && await p.locator('a[href^="https://calendar.google.com"]').count() === 1))
      await p.getByRole('button', { name: 'Confirmar entrevista' }).click(); await p.waitForTimeout(700)
      const t2 = await p.locator('body').innerText(); await snap(p, label, '6_persona_confirmo')
      out.push(`[${label}] confirma: envía «confirmar» y muestra «¡Confirmaste tu entrevista!» con opción de pedir otro horario: ` + (calls.some((c) => c[0] === 'public_ext_interview_respond' && JSON.parse(c[1]).p_action === 'confirmar') && /¡Confirmaste tu entrevista!/.test(t2) && /Ya no puedo, pedir otro horario/.test(t2)))
      await p.getByRole('button', { name: 'Ya no puedo, pedir otro horario' }).click(); await p.waitForTimeout(300)
      await p.getByLabel('¿Cuándo te acomoda? (opcional)').fill('Puedo después de las 15:00'); await p.getByRole('button', { name: 'Pedir otro horario' }).click(); await p.waitForTimeout(700)
      const sentOther = calls.find((c) => c[0] === 'public_ext_interview_respond' && JSON.parse(c[1]).p_action === 'otro')
      out.push(`[${label}] pide otro horario con comentario y ve «Pediste otro horario»: ` + (!!sentOther && JSON.parse(sentOther[1]).p_note === 'Puedo después de las 15:00' && /Pediste otro horario/.test(await p.locator('body').innerText())))
      // Sin desborde horizontal en celular
      if (label === 'celular') out.push(`[${label}] la página del enlace no se desborda a 390 px: ` + ((await p.evaluate(() => document.documentElement.scrollWidth)) <= 390))
      await ctx.close() }

    // 4) Enlace inválido o cancelado: mensajes claros
    { const calls = []
      let ctx = await ctxFor(b, device, { logged: false, calls, rpc: { public_ext_interview: null } }); let p = await ctx.newPage()
      await go(p, '/entrevista/' + TOK)
      out.push(`[${label}] enlace inválido: «Este enlace no es válido o ya venció»: ` + /Este enlace no es válido o ya venció/.test(await p.locator('body').innerText()))
      await ctx.close()
      ctx = await ctxFor(b, device, { logged: false, calls, rpc: { public_ext_interview: { first_name: 'Ana', company: 'Nova Retail', job_title: 'Bodeguero/a', starts_at: START, ends_at: END, mode: 'presencial', meeting_url: '', address: 'Av. Siempre Viva 123', comuna: 'Talca', notes: '', status: 'cancelada', candidate_note: '', cancel_reason: 'Se cerró la vacante', can_respond: false } } }); p = await ctx.newPage()
      await go(p, '/entrevista/' + TOK); const t = await p.locator('body').innerText()
      out.push(`[${label}] cancelada: muestra el motivo y no deja confirmar: ` + (/Nova Retail canceló esta entrevista/.test(t) && /Se cerró la vacante/.test(t) && await p.getByRole('button', { name: 'Confirmar entrevista' }).count() === 0))
      await ctx.close() }

    // 5) Agenda: la entrevista sin cuenta aparece en «Próximas entrevistas» y en su día, con acceso a la ficha
    { const calls = []
      const ctx = await ctxFor(b, device, { logged: true, calls, rpc: { my_onboarding: hidden, my_companies: [{ company_id: CO, role: 'owner', inherited: false, companies: company }], company_agenda: [],
        company_ext_agenda: [{ id: IV, external_id: EID, slot_id: null, job_id: JOB, job_title: 'Bodeguero/a', name: 'Ana María Externa', starts_at: START, ends_at: END, mode: 'online', meeting_url: '', address: '', comuna: '', status: 'propuesta', candidate_note: '' }] } })
      const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message))
      await go(p, '/agenda'); await snap(p, label, '7_agenda')
      const t = await p.locator('body').innerText()
      out.push(`[${label}] Agenda: «Próximas entrevistas» incluye a Ana (sin cuenta, esperando respuesta) con enlace a su ficha: ` + (/Ana María Externa/.test(t) && /Sin cuenta · esperando respuesta/.test(t) && await p.locator(`a[href="/vacantes/${JOB}/externo/${EID}"]`).count() >= 1))
      await ctx.close() }
  }
  out.push('errores JS: ' + (errs.length ? errs.slice(0, 3).join(' | ') : 'none'))
  console.log(out.join('\n')); await b.close()
})()
