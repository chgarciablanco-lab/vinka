// Auditoría 11-12, hallazgo 10: el anexo de tests nunca queda incompleto sin advertirlo
import { describe, it, expect, vi } from 'vitest'
vi.mock('../lib/supabase', () => ({ supabase: {} }))
import { loadAnnex, MAX_ANNEX } from '../lib/annex'

const blob = (s) => ({ arrayBuffer: async () => new TextEncoder().encode(s).buffer })
const files = Array.from({ length: 7 }, (_, i) => ({ name: `Test ${i + 1}.pdf`, path: `x/test${i + 1}.pdf` }))
describe('anexos del informe', () => {
  it('7 anexos con 1 descarga fallida: 5 incluidos, 1 fallido y 1 fuera del máximo, todos informados por nombre', async () => {
    const dl = async (path) => (path.endsWith('test3.pdf') ? { data: null, error: { message: 'red' } } : { data: blob(path), error: null })
    const r = await loadAnnex(files, dl)
    expect(MAX_ANNEX).toBe(6)
    expect(r.items.map((x) => x.name)).toEqual(['Test 1.pdf', 'Test 2.pdf', 'Test 4.pdf', 'Test 5.pdf', 'Test 6.pdf'])
    expect(r.failed).toEqual(['Test 3.pdf'])
    expect(r.skipped).toEqual(['Test 7.pdf'])
  })
  it('una descarga que lanza excepción también queda informada', async () => {
    const r = await loadAnnex(files.slice(0, 2), async (p) => { if (p.endsWith('1.pdf')) throw new Error('x'); return { data: blob(p), error: null } })
    expect(r.failed).toEqual(['Test 1.pdf']); expect(r.items.length).toBe(1)
  })
})

describe('ensamblado del PDF', () => {
  it('un PDF ilegible no se omite en silencio: se informa por nombre y se cuentan las páginas incorporadas', async () => {
    const { PDFDocument } = await import('pdf-lib')
    const mk = async (n) => { const d = await PDFDocument.create(); for (let i = 0; i < n; i++) d.addPage(); return d.save() }
    const { appendPdfs } = await import('../lib/reportExport')
    const r = await appendPdfs(await mk(1), [{ name: 'Bueno.pdf', bytes: await mk(2) }, { name: 'Dañado.pdf', bytes: new Uint8Array([1, 2, 3]) }])
    expect(r.included).toEqual([{ name: 'Bueno.pdf', pages: 2 }])
    expect(r.unreadable).toEqual(['Dañado.pdf'])
    expect((await PDFDocument.load(r.bytes)).getPageCount()).toBe(3)
  })
})
