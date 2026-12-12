// Serve only the local Vite build. No request leaves the browser.
const { chromium } = require('../../sim/node_modules/playwright-core')
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict')
const { web, db } = require('../../sim/actions.cjs')
const { assertSimulator } = require('../../infra/simulador/guard.cjs')
assertSimulator({ ...process.env, SIM_SUPABASE_URL: db })
;(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.SIM_CHROME || '/usr/bin/chromium',
  })
  try {
    for (const width of [360, 390, 1440]) {
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        serviceWorkers: 'block',
      })
      page.setDefaultTimeout(5000)
      await page.route('**/*', (r) => {
        const u = new URL(r.request().url())
        if (u.origin !== web) return r.abort()
        const file = path.resolve('dist', '.' + u.pathname)
        return r.fulfill({
          path:
            file.startsWith(path.resolve('dist') + '/') &&
            fs.existsSync(file) &&
            fs.statSync(file).isFile()
              ? file
              : 'dist/index.html',
        })
      })
      await page.routeWebSocket('**/*', (ws) => ws.close())
      for (const route of ['/', '/ingresar']) {
        await page.goto(web + route)
        await page.getByTestId('sim-banner').waitFor()
        await (
          route === '/'
            ? page.getByText('Contrata mejor', { exact: false }).first()
            : page.getByRole('button', { name: 'Iniciar sesión' })
        ).waitFor()
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
        )
        console.log(width, route, 'OK')
      }
      await page.close()
    }
  } finally {
    await browser.close()
  }
})()
