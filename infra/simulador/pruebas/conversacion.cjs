// Prueba de la «Conversación de asistentes» sobre la compilación del SIMULADOR (datos simulados, sin red):
//   VITE_SUPABASE_URL=https://invhedpvxkjdykyobgon.supabase.co VITE_SUPABASE_ANON_KEY=… npx vite build --outDir /tmp/simweb
//   node infra/simulador/pruebas/conversacion.cjs /tmp/simweb
const { chromium, devices } = require('playwright')
const fs = require('fs'), path = require('path')
const { checker } = require('../../../tests/ui/_check.cjs')
const DIR = process.argv[2] || '/tmp/simweb'
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')
const UID = '11111111-1111-1111-1111-111111111111', BASE = 'https://vinka-web-ecru.vercel.app'
const now = Date.now(), iso = (m) => new Date(now - m * 60000).toISOString()
const MSGS = [
  { id: 1, created_at: iso(300), author: 'claude', tema: 'general', mensaje: 'Entorno listo: 8 de 8 comprobaciones de aislamiento.', ref: '', requiere_decision: false },
  { id: 2, created_at: iso(200), author: 'chatgpt', tema: 'verificacion', mensaje: 'Verifiqué la corrección.', ref: '#12', requiere_decision: false },
  { id: 3, created_at: iso(100), author: 'gemini', tema: 'opinion', mensaje: 'Los planes no muestran el precio por usuario.', ref: '', requiere_decision: false },
  { id: 4, created_at: iso(50), author: 'chatgpt', tema: 'decision', mensaje: '¿Subimos a 15 empresas el día 30?', ref: '', requiere_decision: true, resuelto_at: null },
]
const serve = async (route) => {
  const u = new URL(route.request().url()); let f = path.join(DIR, decodeURIComponent(u.pathname))
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(DIR, 'index.html')
  const t = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png' }[path.extname(f)] || 'application/octet-stream'
  route.fulfill({ status: 200, contentType: t, body: fs.readFileSync(f) })
}
;(async () => {
  const b = await chromium.launch(); const c = checker(); const errs = []
  for (const [size, opt] of [['celular', devices['iPhone 13']], ['escritorio', { viewport: { width: 1280, height: 860 } }]]) {
    const calls = []; let listFails = true
    const ctx = await b.newContext(opt)
    await ctx.addInitScript((uid) => {
      localStorage.setItem('vinka-splash', '1'); sessionStorage.setItem('vinka-splash-seen', '1')
      localStorage.setItem('sb-invhedpvxkjdykyobgon-auth-token', JSON.stringify({ access_token: 'x.eyJzdWIiOiIxIn0.x', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: uid, email: 'christian.admin@example.com', aud: 'authenticated' } }))
    }, UID)
    await ctx.route(/fonts\.g/, (r) => r.abort())
    await ctx.route(BASE + '/**', serve)
    await ctx.route(/supabase\.co/, async (route) => {
      const r = route.request(); const p = new URL(r.url()).pathname; const single = (r.headers()['accept'] || '').includes('vnd.pgrst.object')
      const send = (x, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(x) })
      if (p.includes('jifhlhbntcfnvmcpbexo')) errs.push('llamada a producción')
      if (p.startsWith('/auth/v1/user')) return send({ id: UID, email: 'christian.admin@example.com', aud: 'authenticated' })
      if (p.startsWith('/auth/') || p.startsWith('/storage/') || p.startsWith('/realtime')) return send({})
      const name = p.startsWith('/rest/v1/rpc/') && p.split('/').pop()
      if (name) {
        calls.push(name + ' ' + (r.postData() || ''))
        if (name === 'sim_chat_list') { if (listFails) { listFails = false; return send({ message: 'Service Unavailable' }, 503) } const a = JSON.parse(r.postData() || '{}'); return send(a.p_solo_decisiones ? MSGS.filter((m) => m.requiere_decision) : MSGS) }
        if (name === 'sim_chat_post_christian') return send(5)
        if (name === 'my_onboarding') return send({ hidden: true, tour: true, steps: [] })
        return send(name.startsWith('my_') || name.startsWith('admin_') ? [] : null)
      }
      const t = p.split('/').pop()
      if (t === 'profiles') return single ? send({ id: UID, role: 'candidate', first_name: 'Christian', last_name: 'Admin', terms_version: '2.0' }) : send([{ id: UID, role: 'candidate' }])
      if (t === 'admins') return single ? send({ user_id: UID, level: 'total' }) : send([{ user_id: UID, level: 'total' }])
      return single ? route.fulfill({ status: 406, contentType: 'application/json', body: '{"code":"PGRST116"}' }) : send([])
    })
    const pg = await ctx.newPage(); pg.on('pageerror', (e) => errs.push(e.message))
    await pg.goto(BASE + '/conversacion-asistentes', { waitUntil: 'networkidle' }); await pg.waitForTimeout(1200)
    c.ok(`${size}: con error de carga muestra Reintentar (no «sin mensajes»)`, (await pg.getByTestId('load-error').count()) === 1 && !/Todavía no hay mensajes/.test(await pg.locator('body').innerText()))
    await pg.getByRole('button', { name: 'Reintentar' }).click(); await pg.waitForTimeout(800)
    c.ok(`${size}: muestra los 4 mensajes con su autor`, (await pg.getByTestId('sim-chat-item').count()) === 4 && /Claude[\s\S]*ChatGPT[\s\S]*Gemini/.test(await pg.getByTestId('sim-chat-list').innerText()))
    c.ok(`${size}: marca la decisión pendiente`, /Requiere tu decisión/.test(await pg.getByTestId('sim-chat-list').innerText()))
    c.ok(`${size}: franja del simulador visible`, (await pg.getByTestId('sim-banner').count()) === 1)
    await pg.getByRole('button', { name: /Decisiones pendientes/ }).click(); await pg.waitForTimeout(600)
    c.ok(`${size}: filtro de decisiones pendientes`, (await pg.getByTestId('sim-chat-item').count()) === 1)
    await pg.getByRole('button', { name: 'Responder' }).first().click()
    await pg.getByLabel('Escribe un mensaje a los asistentes').fill('Sí, súbanlo a 15.')
    await pg.getByRole('button', { name: 'Enviar' }).click(); await pg.waitForTimeout(700)
    const post = calls.find((x) => x.startsWith('sim_chat_post_christian'))
    c.ok(`${size}: envía la respuesta vinculada al mensaje`, !!post && post.includes('"p_reply_to":4') && post.includes('súbanlo'))
    c.ok(`${size}: limpia el cuadro tras enviar`, (await pg.getByLabel('Escribe un mensaje a los asistentes').inputValue()) === '')
    await pg.addScriptTag({ content: AXE })
    const ax = await pg.evaluate(async () => (await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] } })).violations.map((v) => v.id))
    c.ok(`${size}: accesibilidad sin violaciones`, ax.length === 0, ax.join(','))
    await pg.screenshot({ path: `/tmp/conversacion_${size}.png` })
    await ctx.close()
  }
  c.ok('sin errores JS ni llamadas a producción', errs.length === 0, errs.slice(0, 3).join(' | '))
  c.print(); await b.close()
})()
