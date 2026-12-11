// Auditoría 11-12, hallazgo 14: el resumen de pruebas no puede ocultar fallos que la herramienta ya encontró
import { describe, it, expect } from 'vitest'
import { createRequire } from 'module'
const { failures } = createRequire(import.meta.url)('../../tests/ui/_eval.cjs')

describe('evaluador de pruebas de pantalla', () => {
  it('detecta comprobaciones falsas, errores JS, violaciones axe y rutas redirigidas', () => {
    expect(failures('Plan y uso: fecha de renovación: false')).toContain('Plan y uso: fecha de renovación: false')
    expect(failures('a: true\nerrores JS: TypeError x').length).toBe(1)
    expect(failures('pantallas revisadas: 124\nviolaciones axe: 2').length).toBe(1)
    expect(failures('pantallas revisadas: 10\nrutas redirigidas (no probadas): 3 · x').length).toBe(1)
    expect(failures('a: true\nvalor: NULO').length).toBe(1)
  })
  it('acepta salidas limpias y exige al menos una comprobación', () => {
    expect(failures('a: true\nerrores JS: none')).toEqual([])
    expect(failures('pantallas revisadas: 124 · con desborde horizontal: 0 · con errores JS: 0\nviolaciones axe: 0\nrutas redirigidas (no probadas): 0')).toEqual([])
    expect(failures('nada que ver')).toEqual(['sin comprobaciones: el guion no verificó nada'])
  })
})
