// Ficha del postulante: pestañas visibles en celular y acciones según la etapa (datos simulados)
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
const co = (extra) => ({ my_onboarding: hidden, my_companies: [{ company_id: CO, role: 'owner', inherited: false, companies: company }], external_detail: detail, ext_interviews_for: [], company_agenda: [], ...extra })

// Ficha de un postulante (celular): cada pestaña muestra su contenido de inmediato arriba, y con el proceso terminado
// no se ofrecen acciones que ya no corresponden (proponer entrevista, enviar otra carta).
const EV = { id: 'ev1', author_id: 'otro', author: 'Pedro Equipo', recommendation: 'si', overall: 4, scores: { experiencia: 4 }, note: 'Buena atención al cliente', updated_at: new Date().toISOString() }
const hired = { ...detail, evaluations: [EV], external: { ...external, stage: 'contratado', col: 'contratado', headline: '' }, events: [{ kind: 'offer_accepted', at: new Date().toISOString(), actor: null, detail: {} }] }
;(async () => {
  const b = await chromium.launch(); const out = []; const errs = []
  for (const [label, device] of [['celular', devices['iPhone 13']], ['escritorio', { viewport: { width: 1366, height: 860 } }]]) {
    const go = async (p, path) => { await p.goto(BASE + path, { waitUntil: 'networkidle' }); await p.waitForTimeout(700); await p.evaluate(() => document.getElementById('splash')?.remove()) }
    const inView = async (p, re) => p.evaluate((src) => { const re = new RegExp(src); const el = [...document.querySelectorAll('p,span,textarea,button,div')].find((x) => x.children.length === 0 && re.test(x.textContent + (x.placeholder || ''))); if (!el) return false; const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight }, re.source)
    { const calls = []
      const ctx = await ctxFor(b, device, { logged: true, calls, rpc: co({ external_detail: hired, ext_offers_for: [offerRow('aceptada', { responded_at: new Date().toISOString() })] }) })
      const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message))
      await go(p, `/vacantes/${JOB}/externo/${EID}`)
      const t = await p.locator('body').innerText(); await snap(p, label, 'f1_perfil')
      out.push(`[${label}] Perfil muestra la carta aceptada: ` + /Ana aceptó la oferta/.test(t))
      out.push(`[${label}] contratada: sin «Proponer entrevista» ni cuadro de entrevista vacío: ` + (!/Proponer entrevista/.test(t) && await p.locator('text=Propón un día y hora').count() === 0))
      out.push(`[${label}] contratada: sin «Enviar una nueva carta»: ` + !/Enviar una nueva carta/.test(t))
      out.push(`[${label}] contratada: sin «Copiar a otra vacante»: ` + !/Copiar a otra vacante/.test(t))
      out.push(`[${label}] sin guion vacío bajo el nombre (muestra el correo): ` + /ana@example\.com/.test(await p.locator('.sticky').first().innerText()))
      await p.mouse.wheel(0, 600); await p.waitForTimeout(200)
      for (const [tab, re] of [['Evaluación', /Buena atención al cliente/], ['Notas', /Aún no hay notas|Escribe una nota/], ['Historial', /ofert|acept/i]]) {
        await p.getByRole('button', { name: new RegExp('^' + tab) }).click(); await p.waitForTimeout(300); await snap(p, label, 'f2_' + tab)
        const body = await p.locator('body').innerText()
        out.push(`[${label}] «${tab}»: no muestra los cuadros de entrevista/carta: ` + !/Carta oferta\s*Sin cuenta/.test(body))
        out.push(`[${label}] «${tab}»: su contenido queda a la vista: ` + await inView(p, re))
      }
      await p.getByRole('button', { name: /^Evaluación/ }).click(); await p.waitForTimeout(300)
      const ev = await p.locator('body').innerText()
      out.push(`[${label}] contratada: Evaluación solo de consulta (ve la del equipo, sin calificar ni editar): ` + (/El proceso terminó/.test(ev) && /Pedro Equipo/.test(ev) && !/Guardar evaluación|Editar mi evaluación/.test(ev)))
      await p.getByRole('button', { name: /^Perfil/ }).click(); await p.waitForTimeout(300)
      out.push(`[${label}] volver a «Perfil» muestra otra vez la carta: ` + /Ana aceptó la oferta/.test(await p.locator('body').innerText()))
      await ctx.close() }
    { const calls = []
      const ctx = await ctxFor(b, device, { logged: true, calls, rpc: co({ external_detail: { ...hired, evaluations: [] }, ext_offers_for: [offerRow('aceptada')] }) })
      const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message))
      await go(p, `/vacantes/${JOB}/externo/${EID}`)
      out.push(`[${label}] contratada y nadie evaluó: no aparece la pestaña Evaluación: ` + (await p.getByRole('button', { name: /^Evaluación/ }).count() === 0))
      await ctx.close() }
    { const calls = []
      const ctx = await ctxFor(b, device, { logged: true, calls, rpc: co({ ext_offers_for: [] }) })
      const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message))
      await go(p, `/vacantes/${JOB}/externo/${EID}`)
      const t = await p.locator('body').innerText()
      out.push(`[${label}] en proceso: sigue «Proponer entrevista», «Enviar carta oferta» y «Copiar a otra vacante»: ` + (/Proponer entrevista/.test(t) && /Enviar carta oferta/.test(t) && /Copiar a otra vacante/.test(t)))
      await p.getByRole('button', { name: /^Evaluación/ }).click(); await p.waitForTimeout(300)
      out.push(`[${label}] en proceso: Evaluación permite calificar: ` + /Guardar evaluación/.test(await p.locator('body').innerText()))
      await ctx.close() }
  }
  out.push('errores JS: ' + (errs.length ? errs.slice(0, 3).join(' | ') : 'none'))
  console.log(out.join('\n')); await b.close()
})()
