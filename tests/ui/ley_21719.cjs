// Ley 21.719 (revisión del 12-12-2026): textos versionados y su aceptación, solicitudes de derechos con plazo, aviso y canal
// para postulantes sin cuenta, autorización de evaluaciones por la propia persona y video con autorización expresa (datos simulados)
const { OUT, BASE } = require('./_config.cjs')
const { chromium, devices } = require('playwright')
const UID = '11111111-1111-1111-1111-111111111111'
const TOK = '99999999-9999-9999-9999-999999999999'
const inDays = (n) => new Date(Date.now() + n * 864e5).toISOString()

async function ctxFor(b, { logged, tables = {}, rpc = {}, calls }) {
  const ctx = await b.newContext(devices['iPhone 13'])
  await ctx.addInitScript(([uid, logged]) => {
    localStorage.setItem('vinka-splash', '1'); sessionStorage.setItem('vinka-splash-seen', '1')
    if (logged) localStorage.setItem('sb-jifhlhbntcfnvmcpbexo-auth-token', JSON.stringify({ access_token: 'x.eyJzdWIiOiIxIn0.x', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 86400 * 30, user: { id: uid, email: 't@example.com', aud: 'authenticated' } }))
  }, [UID, logged])
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort())
  await ctx.route(/supabase\.co/, async (route) => {
    const r = route.request(); const path = new URL(r.url()).pathname; const single = (r.headers()['accept'] || '').includes('vnd.pgrst.object')
    const send = (x, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(x) })
    if (path.startsWith('/auth/v1/user')) return logged ? send({ id: UID, email: 't@example.com', aud: 'authenticated' }) : send({}, 401)
    if (path.startsWith('/auth/') || path.startsWith('/storage/')) return send({})
    const name = path.startsWith('/rest/v1/rpc/') && path.split('/').pop()
    if (name) { calls.push(name + ' ' + (r.postData() || '')); const v = rpc[name]; return send(typeof v === 'function' ? v(JSON.parse(r.postData() || '{}')) : v !== undefined ? v : name.startsWith('my_') || name.endsWith('s') ? [] : null) }
    const t = path.split('/').pop()
    if (r.method() === 'PATCH') { calls.push('PATCH ' + t + ' ' + (r.postData() || '')); return send([]) }
    const d = typeof tables[t] === 'function' ? tables[t]() : tables[t]
    if (single) return d ? send(Array.isArray(d) ? d[0] : d) : route.fulfill({ status: 406, contentType: 'application/json', body: '{"code":"PGRST116"}' })
    return send(d ? (Array.isArray(d) ? d : [d]) : [])
  })
  return ctx
}

;(async () => {
  const b = await chromium.launch(); const out = []; const errs = []
  const track = (p) => p.on('pageerror', (e) => errs.push(e.message))

  // 1) Política versionada con las secciones nuevas
  {
    const calls = []; const ctx = await ctxFor(b, { logged: false, calls }); const p = await ctx.newPage(); track(p)
    await p.goto(BASE + '/legal/privacidad', { waitUntil: 'networkidle' }); await p.waitForTimeout(500)
    const t = await p.locator('body').innerText()
    out.push('política con versión 2.0 y base legal por finalidad: ' + (/Versión 2\.0/.test(t) && /con qué base legal/.test(t) && /interés legítimo/.test(t)))
    out.push('política explica puntaje de IA, filtros y revisión humana: ' + (/porcentaje de 0 a 100/.test(t) && /No cumple filtro/.test(t) && /revisión humana|que una persona lo revise/.test(t)))
    out.push('política incluye evaluaciones y DISC, países y plazos: ' + (/Evaluaciones psicolaborales y test DISC/.test(t) && /São Paulo, Brasil/.test(t) && /Estados Unidos/.test(t) && /36 meses/.test(t)))
    out.push('ya no afirma que no guarda datos sensibles: ' + (!/ni guardamos tu RUT/.test(t) && /Datos que pueden ser sensibles/.test(t)))
    await p.goto(BASE + '/legal/terminos', { waitUntil: 'networkidle' }); await p.waitForTimeout(400)
    out.push('términos con cláusula de encargo y subencargados: ' + /encargo de tratamiento/.test(await p.locator('body').innerText()))
    await ctx.close()
  }

  // 2) Cuenta con versión anterior: aviso, aceptar registra la versión; solicitud sobre los datos con plazo
  {
    const calls = []; let version = null
    const ctx = await ctxFor(b, { logged: true, calls,
      tables: { profiles: () => ({ id: UID, role: 'candidate', first_name: 'Camila', last_name: 'Rojas', terms_version: version }), candidate_profiles: { user_id: UID, onboarding_done: true, is_public: true, headline: 'Vendedora' } },
      rpc: { job_feed: [], accept_legal: () => { version = '2.0'; return { version } }, privacy_request_create: { id: 'r1', due_at: inDays(30) } } })
    const p = await ctx.newPage(); track(p)
    await p.goto(BASE + '/cuenta', { waitUntil: 'networkidle' }); await p.waitForTimeout(900)
    const banner = p.getByTestId('legal-update')
    out.push('cuenta con versión anterior ve el aviso de actualización: ' + (await banner.isVisible()))
    await banner.getByRole('button', { name: 'Ver cambios' }).click()
    out.push('el aviso lista los cambios: ' + /puntaje de calce/.test(await banner.innerText()))
    await p.screenshot({ path: OUT + 'ley-aviso-version.png' })
    await banner.getByRole('button', { name: 'Acepto' }).click(); await p.waitForTimeout(900)
    out.push('aceptar registra la versión y el aviso desaparece: ' + (calls.some((c) => c.startsWith('accept_legal') && c.includes('"2.0"')) && (await p.getByTestId('legal-update').count()) === 0))
    await p.getByRole('button', { name: 'Hacer una solicitud' }).click(); await p.waitForTimeout(300)
    await p.locator('select').selectOption('revision_humana')
    await p.getByPlaceholder(/puntaje de IA/).fill('El puntaje de IA no considera mi experiencia en caja.')
    await p.getByRole('button', { name: 'Enviar solicitud' }).click(); await p.waitForTimeout(600)
    const t = await p.locator('body').innerText()
    out.push('solicitud de revisión humana enviada con su plazo: ' + (calls.some((c) => c.startsWith('privacy_request_create') && c.includes('revision_humana')) && /Recibimos tu solicitud/.test(t) && /a más tardar el/.test(t)))
    await p.screenshot({ path: OUT + 'ley-solicitud.png' })
    await ctx.close()
  }

  // 3) Sin cuenta: «Tu proceso» dice quién es responsable, de dónde obtuvo los datos y permite pedir algo sobre ellos
  {
    const calls = []
    const ctx = await ctxFor(b, { logged: false, calls, rpc: {
      public_ext_status: { first_name: 'Ana', company: { display_name: 'Nova Retail' }, job_title: 'Bodeguero/a', stage: 'nuevo', step: 1, since: inDays(-2), source: 'Computrabajo', interview: null, offer: null },
      public_privacy_request: { id: 'r2', due_at: inDays(30) } } })
    const p = await ctx.newPage(); track(p)
    await p.goto(BASE + '/proceso/' + TOK, { waitUntil: 'networkidle' }); await p.waitForTimeout(700)
    const box = p.getByTestId('tus-datos')
    const t = await box.innerText()
    out.push('«Tu proceso» informa responsable, fuente y plazo: ' + (/Nova Retail es responsable/.test(t) && /desde Computrabajo/.test(t) && /12 meses/.test(t)))
    await box.getByRole('button', { name: /Hacer una solicitud/ }).click()
    await box.locator('select').selectOption('supresion'); await box.locator('textarea').fill('Quiero que borren mis datos.')
    await box.getByRole('button', { name: 'Enviar solicitud' }).click(); await p.waitForTimeout(600)
    out.push('la solicitud sin cuenta usa su enlace personal: ' + (calls.some((c) => c.startsWith('public_privacy_request') && c.includes(TOK) && c.includes('supresion')) && /Recibimos tu solicitud/.test(await box.innerText())))
    await p.screenshot({ path: OUT + 'ley-tu-proceso.png', fullPage: true })
    await ctx.close()
  }

  // 4) Autorización de una evaluación por la propia persona, y retiro
  {
    const calls = []; let status = 'pendiente'
    const ctx = await ctxFor(b, { logged: false, calls, rpc: {
      public_eval_consent: () => ({ status, first_name: 'Pedro', company: 'Consultora Sur', client: 'Alemán Experto', title: 'Jefe de local', closed: false, final: false }),
      public_eval_consent_respond: (a) => { status = a.p_accept ? 'autorizada' : 'rechazada'; return status } } })
    const p = await ctx.newPage(); track(p)
    await p.goto(BASE + '/autorizacion/tok-abc', { waitUntil: 'networkidle' }); await p.waitForTimeout(600)
    const terms = await p.getByTestId('consent-terms').innerText()
    out.push('la persona ve qué datos, IA en EE.UU., quién ve el informe y plazos: ' + (/transcripción/.test(terms) && /Estados Unidos/.test(terms) && /Alemán Experto/.test(terms) && /12 meses/.test(terms)))
    const btn = p.getByRole('button', { name: 'Autorizo', exact: true })
    out.push('no se puede autorizar sin marcar la casilla: ' + (await btn.isDisabled()))
    await p.getByRole('checkbox').check(); await btn.click(); await p.waitForTimeout(700)
    out.push('autoriza y lo ve confirmado: ' + (calls.some((c) => c.startsWith('public_eval_consent_respond') && c.includes('true')) && /Autorizaste la evaluación/.test(await p.locator('body').innerText())))
    p.once('dialog', (d) => d.accept())
    await p.getByRole('button', { name: 'Retirar mi autorización' }).click(); await p.waitForTimeout(700)
    out.push('puede retirar su autorización: ' + (calls.some((c) => c.startsWith('public_eval_consent_respond') && c.includes('false')) && /No autorizaste/.test(await p.locator('body').innerText())))
    await p.screenshot({ path: OUT + 'ley-autorizacion.png' })
    await ctx.close()
  }

  // 5) Video: sin autorización no se puede subir; un video antiguo sin autorización se avisa y se autoriza con un toque
  {
    const calls = []; let consentAt = null
    const cp = (video) => ({ user_id: UID, onboarding_done: true, is_public: true, headline: 'Vendedora', intro_visibility: 'all', video_path: video, video_consent_at: consentAt })
    let video = null
    const ctx = await ctxFor(b, { logged: true, calls, tables: { profiles: { id: UID, role: 'candidate', first_name: 'Camila', last_name: 'Rojas', terms_version: '2.0' }, candidate_profiles: () => cp(video) }, rpc: { job_feed: [] } })
    const p = await ctx.newPage(); track(p)
    await p.goto(BASE + '/perfil/presentacion', { waitUntil: 'networkidle' }); await p.waitForTimeout(800)
    await p.getByRole('tab', { name: /VIDEO/ }).click()
    const up = p.getByRole('button', { name: 'Grabar o subir' })
    const before = await up.isDisabled()
    await p.getByTestId('video-consent').check()
    out.push('subir video exige la casilla de autorización: ' + (before && !(await up.isDisabled())))
    await ctx.close()
    const ctx2 = await ctxFor(b, { logged: true, calls, tables: { profiles: { id: UID, role: 'candidate', first_name: 'Camila', last_name: 'Rojas', terms_version: '2.0' }, candidate_profiles: () => cp(UID + '/intro-1.mp4') }, rpc: { job_feed: [] } })
    const p2 = await ctx2.newPage(); track(p2)
    await p2.goto(BASE + '/perfil/presentacion', { waitUntil: 'networkidle' }); await p2.waitForTimeout(800)
    const pend = p2.getByTestId('video-consent-pending')
    out.push('video anterior sin autorización: se avisa que no se muestra a empresas: ' + (await pend.isVisible()))
    await pend.getByRole('button', { name: /Autorizo mostrar mi video/ }).click(); await p2.waitForTimeout(500)
    out.push('autorizarlo guarda la fecha de autorización: ' + calls.some((c) => c.startsWith('PATCH candidate_profiles') && c.includes('video_consent_at')))
    await p2.screenshot({ path: OUT + 'ley-video.png' })
    await ctx2.close()
  }

  if (errs.length) out.push('errores JS: ' + errs.slice(0, 3).join(' | '))
  console.log(out.join('\n'))
  await b.close()
})()
