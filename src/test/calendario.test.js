// Auditoría 11-12, hallazgo 12: dos exportaciones de la misma entrevista (o tras reprogramar) llevan el mismo UID
import { describe, it, expect } from 'vitest'
import { calendarLinks } from '../lib/dates'

const uidOf = (r) => r.raw.match(/^UID:(.+)$/m)[1]
describe('calendario', () => {
  it('mismo proceso de entrevista → mismo UID, aunque cambie la hora', () => {
    const a = calendarLinks({ title: 'Entrevista', start: '2026-12-15T13:00:00Z', end: '2026-12-15T13:30:00Z', uid: 'entrevista-abc' })
    const b = calendarLinks({ title: 'Entrevista', start: '2026-12-15T13:00:00Z', end: '2026-12-15T13:30:00Z', uid: 'entrevista-abc' })
    const c = calendarLinks({ title: 'Entrevista', start: '2026-12-18T15:00:00Z', end: '2026-12-18T15:30:00Z', uid: 'entrevista-abc' })
    expect(uidOf(a)).toBe('entrevista-abc@vinka'); expect(uidOf(b)).toBe(uidOf(a)); expect(uidOf(c)).toBe(uidOf(a))
    expect(a.raw).toMatch(/^SEQUENCE:\d+$/m)
  })
  it('procesos distintos → UID distintos', () => {
    const a = calendarLinks({ title: 'x', start: '2026-12-15T13:00:00Z', end: '2026-12-15T13:30:00Z', uid: 'entrevista-1' })
    const b = calendarLinks({ title: 'x', start: '2026-12-15T13:00:00Z', end: '2026-12-15T13:30:00Z', uid: 'entrevista-2' })
    expect(uidOf(a)).not.toBe(uidOf(b))
  })
})
