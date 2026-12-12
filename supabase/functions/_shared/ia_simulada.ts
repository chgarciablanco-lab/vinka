// IA simulada para el entorno vinka-simulator: responde como la API de Anthropic, sin llamarla y con costo 0.
// Solo se activa si private.config tiene ai_mode = 'simulada' Y entorno = 'simulador' (en producción no existen esas claves).
// Las respuestas son deterministas (dependen del contenido de la solicitud) y van marcadas con «[Simulado]».

export const simActive = (cfg: any) => cfg?.ai_mode === 'simulada' && cfg?.entorno === 'simulador'

// Número estable entre 0 y 1 a partir de un texto
export function h(s: string, salt = 0): number {
  let x = 2166136261 ^ salt
  for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619) }
  return ((x >>> 0) % 10000) / 10000
}
const pick = <T>(arr: T[], s: string, salt = 0): T => arr[Math.floor(h(s, salt) * arr.length) % arr.length]

const SKILLS = ['Atención al cliente', 'Excel intermedio', 'Trabajo en equipo', 'Manejo de caja', 'Licencia clase B', 'Inventario', 'Comunicación efectiva', 'Office', 'Orientación a resultados', 'Resolución de problemas']
const REQS = [{ text: 'Experiencia mínima de 1 año en el cargo', essential: true }, { text: 'Enseñanza media completa', essential: true }, { text: 'Disponibilidad para turnos', essential: false }, { text: 'Manejo de Excel básico', essential: false }, { text: 'Licencia de conducir clase B', essential: false }]

// Rellena un JSON Schema con valores verosímiles (para respuestas por herramienta)
export function fill(schema: any, key = 'valor', seed = ''): any {
  if (!schema || typeof schema !== 'object') return null
  if (Array.isArray(schema.enum) && schema.enum.length) return pick(schema.enum, seed + key)
  const t = Array.isArray(schema.type) ? schema.type[0] : schema.type
  if (t === 'object' || schema.properties) {
    const o: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(schema.properties || {})) o[k] = fill(v, k, seed)
    return o
  }
  if (t === 'array') {
    const n = Math.max(schema.minItems || 0, Math.min(schema.maxItems ?? 2, 2))
    return Array.from({ length: n }, (_, i) => fill(schema.items || { type: 'string' }, key, seed + i))
  }
  if (t === 'number' || t === 'integer') {
    const lo = schema.minimum ?? 1, hi = schema.maximum ?? (lo + 4)
    const v = lo + h(seed + key) * (hi - lo)
    return t === 'integer' ? Math.round(v) : Math.round(v * 10) / 10
  }
  if (t === 'boolean') return h(seed + key) > 0.3
  const d = String(schema.description || '')
  if (/En síntesis/.test(d)) return '[Simulado] En síntesis, la persona presenta un perfil adecuado para el cargo con aspectos a confirmar en la entrevista.'
  if (/párrafos/i.test(d)) return `[Simulado] Texto de ${key} generado por la IA simulada del entorno de pruebas.\n\nSegundo párrafo de ${key}: no corresponde a un análisis real.`
  return `[Simulado] ${key.replace(/_/g, ' ')} de prueba`
}

function textFor(prompt: string): string {
  const s = prompt
  if (/"score"/.test(s) && /"meets"|"missing"/.test(s)) {
    const score = 35 + Math.round(h(s) * 60)
    return JSON.stringify({ score, summary: `[Simulado] El perfil calza en un ${score}% según la IA simulada del entorno de pruebas.`,
      meets: ['[Simulado] Experiencia en un cargo similar', '[Simulado] Disponibilidad compatible'], missing: ['[Simulado] Falta confirmar un requisito'], check: ['[Simulado] Confirmar referencias'] })
  }
  if (/\[\{"q":/.test(s)) return JSON.stringify([1, 2, 3, 4, 5].map((i) => ({ q: `[Simulado] Pregunta de entrevista ${i}`, why: 'Evaluar experiencia y ajuste' })))
  if (/"scores"/.test(s) && /"strengths"/.test(s)) {
    const sc = (k: string) => 2 + Math.round(h(s, k.length) * 3)
    return JSON.stringify({ scores: { experiencia: sc('experiencia'), habilidades: sc('habilidades'), comunicacion: sc('comunicacion'), motivacion: sc('motivacion'), ajuste: sc('ajuste') },
      summary: '[Simulado] Resumen de los apuntes de la entrevista.', strengths: ['[Simulado] Buena disposición'], doubts: ['[Simulado] Confirmar disponibilidad'] })
  }
  if (/"headline"/.test(s) && /"has_experience"/.test(s)) {
    const cv = (s.match(/Currículum:\n<<<\n([\s\S]*?)\n>>>/) || [])[1] || s
    const first = cv.split('\n').map((l) => l.trim()).find((l) => l.length > 3 && l.length < 80) || 'Persona en búsqueda de empleo'
    return JSON.stringify({ headline: first.slice(0, 60), has_experience: true,
      experiences: [{ role: pick(['Vendedor/a', 'Asistente administrativo/a', 'Operario/a de bodega', 'Cajero/a'], cv), company: 'Empresa de prueba', from: '2022-03', to: '', current: true, description: '[Simulado] Funciones extraídas por la IA simulada' }],
      education: [{ level: 'Media', title: 'Enseñanza media', institution: 'Liceo de prueba', status: 'Completo' }],
      skills: [pick(SKILLS, cv, 1), pick(SKILLS, cv, 2), pick(SKILLS, cv, 3)], region: '', comuna: '', areas: [],
      bio: '[Simulado] Presentación generada por la IA simulada a partir del CV.' })
  }
  if (/\["Excel","Atención al cliente"\]/.test(s)) return JSON.stringify([pick(SKILLS, s, 1), pick(SKILLS, s, 2), pick(SKILLS, s, 3), pick(SKILLS, s, 4)])
  if (/"essential":true/.test(s)) return JSON.stringify(REQS.slice(0, 3 + Math.floor(h(s) * 3)))
  if (/"suggestion"/.test(s)) return '[]'
  return '[Simulado] Texto redactado por la IA simulada del entorno de pruebas de VINKA. No es una respuesta real.'
}

// Respuesta con la forma de la API de Anthropic Messages
export function simulatedMessages(body: any) {
  const msgs = Array.isArray(body?.messages) ? body.messages : []
  const last = msgs[msgs.length - 1]
  const prompt = typeof last?.content === 'string' ? last.content
    : (Array.isArray(last?.content) ? last.content.filter((b: any) => b?.type === 'text').map((b: any) => b.text).join('\n') : '')
  const usage = { input_tokens: 0, output_tokens: 0 }
  const tool = Array.isArray(body?.tools) ? body.tools.find((t: any) => t.input_schema && /herramienta|entregar|informe/i.test(String(body.system || '') + t.name)) : null
  if (tool && !/crear_reporte/.test(tool.name)) {
    return { content: [{ type: 'tool_use', id: 'sim_' + Math.floor(h(prompt) * 1e8), name: tool.name, input: fill(tool.input_schema, tool.name, prompt) }], stop_reason: 'tool_use', usage, simulated: true }
  }
  return { content: [{ type: 'text', text: textFor(prompt) }], stop_reason: 'end_turn', usage, simulated: true }
}

// fetch que, en modo simulado, responde las llamadas a la API de Anthropic sin salir a internet
export function makeAiFetch(sim: () => boolean) {
  return (url: string, init?: RequestInit): Promise<Response> => {
    if (sim() && String(url).startsWith('https://api.anthropic.com/')) {
      let body: any = {}
      try { body = JSON.parse(String(init?.body || '{}')) } catch { /* cuerpo vacío */ }
      return Promise.resolve(new Response(JSON.stringify(simulatedMessages(body)), { status: 200, headers: { 'content-type': 'application/json' } }))
    }
    return fetch(url, init)
  }
}
