// Prueba de «Informes del simulador» sobre la compilación del SIMULADOR (datos simulados, sin red):
//   VITE_SUPABASE_URL=https://invhedpvxkjdykyobgon.supabase.co VITE_SUPABASE_ANON_KEY=… npx vite build --outDir /tmp/simweb
//   node infra/simulador/pruebas/informes.cjs /tmp/simweb
// Comprueba que cada informe es un enlace ya firmado (Safari en iPhone no abre pestañas tras esperar una respuesta).
const { chromium, devices } = require('playwright')
const fs = require('fs'), path = require('path')
const { checker } = require('../../../tests/ui/_check.cjs')
const DIR = process.argv[2] || '/tmp/simweb'
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')
const UID = '11111111-1111-1111-1111-111111111111', BASE = 'https://vinka-web-ecru.vercel.app'
const SB = 'https://invhedpvxkjdykyobgon.supabase.co'
const serve = async (route) => {
  const u = new URL(route.request().url()); let f = path.join(DIR, decodeURIComponent(u.pathname))
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(DIR, 'index.html')
  const t = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png' }[path.extname(f)] || 'application/octet-stream'
  route.fulfill({ status: 200, contentType: t, body: fs.readFileSync(f) })
}
;(async () => {
  const b = await chromium.launch(process.env.SIM_CHROME ? { executablePath: process.env.SIM_CHROME } : {}); const c = checker(); const errs = []
  for (const [size, opt] of [['celular', devices['iPhone 13']], ['escritorio', { viewport: { width: 1280, height: 860 } }]]) {
    let listFails = true, signs = 0, pdfs = 0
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
      if (r.url().includes('jifhlhbntcfnvmcpbexo')) errs.push('llamada a producción')
      if (p.startsWith('/auth/v1/user')) return send({ id: UID, email: 'christian.admin@example.com', aud: 'authenticated' })
      if (p === '/storage/v1/object/list/informes') {
        if (listFails) { listFails = false; return send({ message: 'Service Unavailable' }, 503) }
        return send([{ name: '2026-12-14.pdf', id: 'a' }, { name: 'ensayo-2026-12-13.pdf', id: 'b' }, { name: 'notas.json', id: 'c' }])
      }
      if (p === '/storage/v1/object/sign/informes') {
        signs++
        const { paths } = JSON.parse(r.postData() || '{}')
        return send(paths.map((x) => x === '2026-12-14.pdf' ? { path: x, signedURL: '/object/sign/informes/' + x + '?token=t', error: null } : { path: x, signedURL: null, error: 'Either the object does not exist or you do not have access to it' }))
      }
      if (p.startsWith('/storage/v1/object/sign/informes/')) { pdfs++; return route.fulfill({ status: 200, contentType: 'application/pdf', body: '%PDF-1.4\n%%EOF' }) }
      if (p.startsWith('/auth/') || p.startsWith('/storage/') || p.startsWith('/realtime')) return send({})
      const name = p.startsWith('/rest/v1/rpc/') && p.split('/').pop()
      if (name) {
        if (name === 'my_onboarding') return send({ hidden: true, tour: true, steps: [] })
        return send(name.startsWith('my_') || name.startsWith('admin_') ? [] : null)
      }
      const t = p.split('/').pop()
      if (t === 'profiles') return single ? send({ id: UID, role: 'candidate', first_name: 'Christian', last_name: 'Admin', terms_version: '2.0' }) : send([{ id: UID, role: 'candidate' }])
      if (t === 'admins') return single ? send({ user_id: UID, level: 'total' }) : send([{ user_id: UID, level: 'total' }])
      return single ? route.fulfill({ status: 406, contentType: 'application/json', body: '{"code":"PGRST116"}' }) : send([])
    })
    const pg = await ctx.newPage(); pg.on('pageerror', (e) => errs.push(e.message))
    await pg.goto(BASE + '/informes-simulacion', { waitUntil: 'networkidle' }); await pg.waitForTimeout(1000)
    c.ok(`${size}: con error de carga muestra Reintentar (no «sin informes»)`, (await pg.getByTestId('load-error').count()) === 1 && !/Todavía no hay informes/.test(await pg.locator('body').innerText()))
    await pg.getByTestId('load-error').getByRole('button', { name: 'Reintentar' }).click(); await pg.waitForTimeout(800)
    const links = pg.getByTestId('sim-report-link')
    c.ok(`${size}: un solo pedido de firma para toda la lista`, signs === 1, 'firmas=' + signs)
    c.ok(`${size}: informe firmado es un enlace directo a una pestaña nueva`, (await links.count()) === 1 && (await links.first().getAttribute('href')).startsWith(SB + '/storage/v1/object/sign/informes/2026-12-14.pdf?token=') && (await links.first().getAttribute('target')) === '_blank')
    c.ok(`${size}: solo lista PDF`, !/notas/.test(await pg.getByTestId('sim-reports').innerText()))
    c.ok(`${size}: informe sin firma ofrece Reintentar en vez de un enlace roto`, /ensayo-2026-12-13/.test(await pg.getByTestId('sim-reports').innerText()) && (await pg.getByTestId('sim-reports').getByRole('button', { name: 'Reintentar' }).count()) === 1)
    const [tab] = await Promise.all([ctx.waitForEvent('page'), links.first().click()])
    await tab.waitForLoadState().catch(() => {})
    c.ok(`${size}: tocar «Abrir PDF» abre el PDF en una pestaña`, tab.url().startsWith(SB + '/storage/v1/object/sign/informes/2026-12-14.pdf') && pdfs >= 1, tab.url())
    await tab.close()
    await pg.addScriptTag({ content: AXE })
    const ax = await pg.evaluate(async () => (await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] } })).violations.map((v) => v.id))
    c.ok(`${size}: accesibilidad sin violaciones`, ax.length === 0, ax.join(','))
    await pg.screenshot({ path: `/tmp/informes_${size}.png` })
    await ctx.close()
  }
  c.ok('sin errores JS ni llamadas a producción', errs.length === 0, errs.slice(0, 3).join(' | '))
  c.print(); await b.close()
})()
