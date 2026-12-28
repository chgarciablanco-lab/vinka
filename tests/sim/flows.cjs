const { chromium } = require('../../sim/node_modules/playwright-core')
const { screen, web, db } = require('../../sim/actions.cjs')
const { assertSimulator } = require('../../infra/simulador/guard.cjs')
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict')
assertSimulator({ ...process.env, SIM_SUPABASE_URL: db })
process.env.SIM_PASSWORD_SEED = 'solo para el navegador local'
const company = {
  id: 'cc',
  display_name: 'Taller SIM',
  verification_status: 'verified',
  kind: 'empresa',
}
const job = {
  id: 'jj',
  number: 1,
  title: 'Asistente SIM p1',
  count: 5,
  company_id: 'cc',
  status: 'draft',
}
const user = {
  id: 'uu',
  email: 'sim-s1@example.com',
  aud: 'authenticated',
  user_metadata: {},
}
;(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.SIM_CHROME || '/usr/bin/chromium',
  })
  try {
    for (const device of [10, 90]) {
      const actor = {
        id: 's1',
        kind: device === 10 ? 'empresa' : 'consultora',
        device,
      }
      const rows = [],
        jobs = []
      let empty = false
      const fake = {
        newContext: async (opts) => {
          const ctx = await browser.newContext(opts)
          const register = ctx.route.bind(ctx)
          ctx.route = async () =>
            register('**/*', async (r) => {
              const req = r.request(),
                u = new URL(req.url())
              if (u.origin === web) {
                const p = path.resolve('dist', '.' + u.pathname)
                return r.fulfill({
                  path:
                    p.startsWith(path.resolve('dist') + '/') &&
                    fs.existsSync(p) &&
                    fs.statSync(p).isFile()
                      ? p
                      : 'dist/index.html',
                })
              }
              if (u.origin !== db) return r.abort()
              const name = u.pathname.split('/').pop()
              const one = req.headers().accept?.includes('vnd.pgrst.object')
              const advisor = actor.kind === 'consultora'
              const values = {
                token: {
                  user,
                  access_token: 'x.eyJzdWIiOiIxIn0.x',
                  refresh_token: 'r',
                  token_type: 'bearer',
                  expires_in: 3600,
                },
                user,
                profiles: [
                  {
                    id: user.id,
                    role: advisor ? 'advisor' : 'company',
                    terms_version: '2.0',
                    terms_accepted_at: '2026-01-01',
                  },
                ],
                my_companies: [{ companies: company, role: 'owner' }],
                advisors: [
                  {
                    user_id: user.id,
                    active: true,
                    terms_accepted_at: '2026-01-01',
                  },
                ],
                jobs: empty ? [] : [{ ...jobs[0], ...job }],
                external_applicants: rows,
                job_pipeline: { job, cards: [] },
              }
              if (req.method() === 'POST' && name === 'jobs')
                jobs.push(req.postDataJSON())
              if (req.method() === 'POST' && name === 'external_applicants')
                rows.push(
                  ...req
                    .postDataJSON()
                    .map((x, i) => ({ ...x, id: 'ext' + i })),
                )
              if (req.method() === 'PATCH' && name === 'external_applicants') {
                const person = rows.find(
                  (x) => 'eq.' + x.id === u.searchParams.get('id'),
                )
                Object.assign(person, req.postDataJSON())
              }
              if (req.method() === 'PATCH' && name === 'jobs')
                Object.assign(job, req.postDataJSON())
              const v = values[name] ?? []
              return r.fulfill({
                json: one && Array.isArray(v) ? (v[0] ?? null) : v,
              })
            })
          return ctx
        },
      }
      for (const size of [70, 90, 10]) {
        const result = await screen(
          fake,
          { actor: { ...actor, device: size }, type: 'retorno' },
          async (tag, bytes) => {
            if (tag === 'fallo') fs.writeFileSync('/tmp/retorno-fallo.png', bytes)
          },
        )
        assert.equal(result.path, actor.kind === 'consultora' ? '/vacantes' : '/')
        assert.equal(result.size.width, size === 70 ? 390 : size === 90 ? 360 : 1440)
        console.log(actor.kind, 'retorno', result.size.width, 'OK')
      }
      empty = true
      await screen(fake, { actor, type: 'retorno' }, async () => {})
      console.log(actor.kind, 'retorno sin vacantes OK')
      empty = false
      for (const type of [
        'proceso',
        'importar',
        'duplicado',
        'tablero',
        'contratar',
        'cerrar',
      ]) {
        const result = await screen(
          fake,
          {
            actor,
            job,
            jobId: job.id,
            type,
            index: 1,
            personId: 'ext1',
            status: job.status,
          },
          async (tag, b) => {
            if (tag === 'fallo') fs.writeFileSync('/tmp/fail.png', b)
          },
        )
        if (type === 'contratar')
          assert.deepEqual(
            rows.filter((x) => x.stage === 'contratado').map((x) => x.id),
            ['ext1'],
          )
        if (type === 'cerrar') {
          assert.ok(result.no_evaluable)
          assert.equal(job.status, 'draft')
        }
        console.log(actor.kind, type, 'OK')
      }
      // Estado exclusivo del doble local. Nunca se publica una oferta.
      job.status = 'published'
      await screen(
        fake,
        { actor, job, jobId: job.id, type: 'cerrar', status: job.status },
        async () => {},
      )
      assert.equal(job.status, 'closed')
      console.log(actor.kind, 'cierre de vacante publicada local OK')
      job.status = 'draft'
      assert.equal(rows.length, 5)
      assert.equal(jobs.length, 1)
      // Publicación por pantalla: solo la usa la prueba única de cierre (sim/prueba-cierre.cjs)
      await screen(
        fake,
        { actor, job, type: 'publicar' },
        async (tag, b) => {
          if (tag === 'fallo') fs.writeFileSync('/tmp/publicar-fallo.png', b)
        },
      )
      assert.equal(jobs.length, 2)
      assert.equal(jobs.at(-1).status, 'published')
      console.log(actor.kind, 'publicación local OK')
    }
  } finally {
    await browser.close()
  }
})()
