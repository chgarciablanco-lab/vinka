// Protección del simulador contra producción (infra/simulador/guard.cjs)
import { describe, it, expect } from 'vitest'
import { createRequire } from 'module'
const { problems, isProductionUrl } = createRequire(import.meta.url)('../../infra/simulador/guard.cjs')

const SIM = 'https://abcdefghijklmnopqrst.supabase.co'
const jwt = (ref) => 'eyJhbGciOiJIUzI1NiJ9.' + Buffer.from(JSON.stringify({ ref, role: 'service_role' })).toString('base64url') + '.firma'

describe('protección del simulador', () => {
  it('acepta un entorno del simulador limpio', () => {
    expect(problems({ SIM_SUPABASE_URL: SIM, SIM_SERVICE_ROLE_KEY: jwt('abcdefghijklmnopqrst'), SIM_WEB_URL: 'https://vinka-simulator.vercel.app' })).toEqual([])
  })
  it('rechaza la URL, una clave o la web de producción', () => {
    expect(problems({ SIM_SUPABASE_URL: 'https://jifhlhbntcfnvmcpbexo.supabase.co' }).join()).toMatch(/PRODUCCIÓN/)
    expect(problems({ SIM_SUPABASE_URL: SIM, SIM_SERVICE_ROLE_KEY: jwt('jifhlhbntcfnvmcpbexo') }).join()).toMatch(/clave de PRODUCCIÓN/)
    expect(problems({ SIM_SUPABASE_URL: SIM, SIM_WEB_URL: 'https://vinka-ats.vercel.app' }).length).toBeGreaterThan(0)
    expect(problems({ SIM_SUPABASE_URL: SIM, OTRA: 'postgres://x@db.jifhlhbntcfnvmcpbexo.supabase.co' }).length).toBe(1)
  })
  it('rechaza una clave de otro proyecto, la falta de URL y un proyecto distinto del esperado', () => {
    expect(problems({ SIM_SUPABASE_URL: SIM, SIM_ANON_KEY: jwt('zzzzzzzzzzzzzzzzzzzz') }).length).toBe(1)
    expect(problems({})).toContain('falta SIM_SUPABASE_URL')
    expect(problems({ SIM_SUPABASE_URL: SIM, SIM_EXPECTED_REF: 'otroproyectoxxxxxxxx' }).length).toBe(1)
  })
  it('identifica URLs de producción para bloquearlas en el navegador', () => {
    expect(isProductionUrl('https://jifhlhbntcfnvmcpbexo.supabase.co/rest/v1/jobs')).toBe(true)
    expect(isProductionUrl('https://vinka-alpha.vercel.app/')).toBe(true)
    expect(isProductionUrl(SIM + '/rest/v1/jobs')).toBe(false)
  })
})
