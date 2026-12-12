// Cargador de un solo uso para el proyecto vinka-simulator: aplica las migraciones del repositorio público en un commit fijo.
// Protegido con un token guardado en la base (sim_loader.token). Se reemplaza por una versión inerte al terminar.
import postgres from 'https://deno.land/x/postgresjs@v3.4.5/mod.js'
const PROD = 'jifhlhbntcfnvmcpbexo'
Deno.serve(async (req) => {
  const dbUrl = Deno.env.get('SUPABASE_DB_URL')!
  const ref = (Deno.env.get('SUPABASE_URL') || '').match(/https:\/\/([a-z]{20})\./)?.[1] || ''
  if (!ref || ref === PROD || dbUrl.includes(PROD)) return new Response('entorno no permitido', { status: 403 })
  const sql = postgres(dbUrl, { prepare: false, max: 1 })
  try {
    const [{ t }] = await sql`select t from sim_loader.token limit 1`
    if (req.headers.get('x-loader-token') !== t) return new Response('no autorizado', { status: 401 })
    const { sha, files, web, run } = await req.json()
    if (!/^[0-9a-f]{40}$/.test(sha)) return new Response('sha no válido', { status: 400 })
    await sql.unsafe(`create schema if not exists supabase_migrations;
      create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text)`)
    const base = `https://raw.githubusercontent.com/chgarciablanco-lab/vinka/${sha}/`
    const out: unknown[] = []
    for (const f of files as string[]) {
      const [version, ...rest] = f.replace(/\.sql$/, '').split('_'); const name = rest.join('_')
      const done = await sql`select 1 from supabase_migrations.schema_migrations where version = ${version}`
      if (done.length) { out.push({ f, skip: true }); continue }
      const r = await fetch(base + 'supabase/migrations/' + f); if (!r.ok) { out.push({ f, error: 'descarga ' + r.status }); break }
      let text = await r.text()
      if (version === '20261106134800') {
        const c = await fetch(base + 'infra/simulador/config_simulador.sql'); if (!c.ok) { out.push({ f, error: 'config ' + c.status }); break }
        text += '\n' + (await c.text()).replaceAll('__SIM_REF__', ref).replaceAll('__SIM_APP_URL__', web)
      }
      try {
        await sql.begin(async (tx) => {
          await tx.unsafe(text)
          await tx`insert into supabase_migrations.schema_migrations (version, name, statements) values (${version}, ${name}, ${[ 'cargado por sim-loader ' + sha ]})`
        })
        out.push({ f, ok: true })
      } catch (e) { out.push({ f, error: String((e as Error).message).slice(0, 500) }); break }
    }
    // Guiones de infra/simulador que se ejecutan siempre (no se registran como migración), p. ej. la configuración
    const okSoFar = !out.some((x) => (x as { error?: string }).error)
    for (const p of (okSoFar ? (run || []) : []) as string[]) {
      if (!/^infra\/simulador\/[\w-]+\.sql$/.test(p)) { out.push({ p, error: 'ruta no permitida' }); break }
      const r = await fetch(base + p); if (!r.ok) { out.push({ p, error: 'descarga ' + r.status }); break }
      const text = (await r.text()).replaceAll('__SIM_REF__', ref).replaceAll('__SIM_APP_URL__', web)
      try { await sql.begin(async (tx) => { await tx.unsafe(text) }); out.push({ p, ok: true }) }
      catch (e) { out.push({ p, error: String((e as Error).message).slice(0, 500) }); break }
    }
    return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json' } })
  } finally { await sql.end() }
})
