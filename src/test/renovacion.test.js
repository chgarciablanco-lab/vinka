// Auditoría 11-12, hallazgo 11: la renovación de cupos se calcula en el día civil de Chile, no en la zona del dispositivo
import { describe, it, expect, afterEach } from 'vitest'
import { nextMonthStart, fmtDateCl, outsideChile, offsetMinutesAt } from '../lib/dates'

const ORIG = process.env.TZ
afterEach(() => { process.env.TZ = ORIG })
const renov = (iso) => fmtDateCl(nextMonthStart(Date.parse(iso)), { day: 'numeric', month: 'long', year: 'numeric' })

describe('fecha de renovación', () => {
  for (const tz of ['UTC', 'America/Santiago', 'America/Punta_Arenas', 'Asia/Tokyo']) {
    it(`dispositivo en ${tz}: 31-dic 23:30 en Chile renueva el 1 de enero`, () => {
      process.env.TZ = tz
      expect(renov('2026-12-31T23:30:00-03:00')).toBe('1 de enero de 2027')
      expect(renov('2026-12-01T00:10:00-03:00')).toBe('1 de enero de 2027')
    })
    it(`dispositivo en ${tz}: fin de mes en invierno (horario -04) y en verano (-03)`, () => {
      process.env.TZ = tz
      expect(renov('2026-06-30T23:30:00-04:00')).toBe('1 de julio de 2026')
      expect(renov('2027-01-31T23:59:00-03:00')).toBe('1 de febrero de 2027')
    })
  }
})
describe('aviso de hora distinta', () => {
  it('Punta Arenas con la misma hora que Santiago no se marca como distinta; Tokio sí', () => {
    const dec = Date.parse('2026-12-11T15:00:00Z'), jul = Date.parse('2026-07-11T15:00:00.123Z')
    process.env.TZ = 'America/Punta_Arenas'; expect(outsideChile(dec)).toBe(false)
    process.env.TZ = 'America/Santiago'; expect(outsideChile(dec)).toBe(false); expect(outsideChile(jul)).toBe(false)
    process.env.TZ = 'Asia/Tokyo'; expect(outsideChile(dec)).toBe(true)
    expect(Number.isInteger(offsetMinutesAt(jul))).toBe(true)
  })
})
