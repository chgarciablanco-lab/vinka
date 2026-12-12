// Entorno de simulación: solo se activa con el Supabase del simulador; en producción nada cambia
import { describe, it, expect } from 'vitest'
import { isSimUrl, SIM } from '../lib/simEnv'
import { hostLanding } from '../lib/siteHost'

describe('entorno de simulación', () => {
  it('se reconoce solo por el proyecto del simulador', () => {
    expect(isSimUrl('https://invhedpvxkjdykyobgon.supabase.co')).toBe(true)
    expect(isSimUrl('https://jifhlhbntcfnvmcpbexo.supabase.co')).toBe(false)
    expect(isSimUrl(undefined)).toBe(false)
    expect(SIM).toBe(false) // en las pruebas (sin variables) se comporta como producción
  })
  it('la portada: en el simulador siempre ATS; en producción según la dirección', () => {
    expect(hostLanding('vinka-web-ecru.vercel.app', true)).toBe('ats')
    expect(hostLanding('vinka-empleo.vercel.app', false)).toBe('empleo')
    expect(hostLanding('vinka-ats.vercel.app', false)).toBe('ats')
    expect(hostLanding('vinka-alpha.vercel.app', false)).toBe(null)
  })
})
