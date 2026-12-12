// Auditoría 11-12, hallazgo 14, y cierre 12-12: el resumen de pruebas no puede ocultar fallos
import { describe, it, expect } from 'vitest'
import { createRequire } from 'module'
const req = createRequire(import.meta.url)
const { failures } = req('../../tests/ui/_eval.cjs')
const { checker } = req('../../tests/ui/_check.cjs')

describe('evaluador de pruebas de pantalla', () => {
  it('detecta comprobaciones falsas, errores JS, violaciones axe y rutas redirigidas', () => {
    expect(failures('Plan y uso: fecha de renovación: false')).toContain('Plan y uso: fecha de renovación: false')
    expect(failures('a: true\nerrores JS: TypeError x').length).toBe(1)
    expect(failures('pantallas revisadas: 124\nviolaciones axe: 2').length).toBe(1)
    expect(failures('pantallas revisadas: 10\nrutas redirigidas (no probadas): 3 · x').length).toBe(1)
    expect(failures('a: true\nvalor: NULO').length).toBe(1)
  })
  it('detecta un falso al comienzo o al medio de una línea (regresión del cierre 12-12)', () => {
    expect(failures('Hoja de pago: false · resumen: true').length).toBe(1)
    expect(failures('a: true · b: false · c: true').length).toBe(1)
    expect(failures('a: true | b: false | c: true').length).toBe(1)
    expect(failures('a: true, b: false, c: true').length).toBe(1)
    expect(failures('lista (a: false) y más: true').length).toBe(1)
    expect(failures('contador: undefined · otro: true').length).toBe(1)
    expect(failures('✘ algo falló\n✔ otra cosa').length).toBe(1)
  })
  it('no confunde textos con «false» dentro de palabras ni valores verdaderos', () => {
    expect(failures('falsedad del aviso: true · falsos positivos: 0 · x: true')).toEqual([])
  })
  it('lee resultados estructurados', () => {
    const ok = 'RESULTADOS {"checks":[{"name":"a","ok":true},{"name":"b","ok":true}]}'
    const bad = 'RESULTADOS {"checks":[{"name":"a","ok":true},{"name":"b","ok":false,"detail":"valor: false"}]}'
    expect(failures(ok)).toEqual([])
    expect(failures(bad)).toEqual(['✘ b (valor: false)'])
    expect(failures('RESULTADOS {"checks":[]}')).toEqual(['sin comprobaciones: el guion no verificó nada'])
    expect(failures('RESULTADOS {roto')).toContain('✘ RESULTADOS ilegible')
  })
  it('el ayudante de aserciones solo aprueba true estricto', () => {
    const c = checker()
    c.ok('verdadero', true); c.ok('falso', false); c.ok('nulo', null); c.ok('texto', 'sí')
    expect(c.checks.map((x) => x.ok)).toEqual([true, false, false, false])
  })
  it('acepta salidas limpias y exige al menos una comprobación', () => {
    expect(failures('a: true\nerrores JS: none')).toEqual([])
    expect(failures('pantallas revisadas: 124 · con desborde horizontal: 0 · con errores JS: 0\nviolaciones axe: 0\nrutas redirigidas (no probadas): 0')).toEqual([])
    expect(failures('nada que ver')).toEqual(['sin comprobaciones: el guion no verificó nada'])
  })
})
