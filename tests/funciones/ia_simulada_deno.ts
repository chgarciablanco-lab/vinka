// Prueba de la IA simulada del simulador: deno run tests/funciones/ia_simulada_deno.ts (todas deben quedar en ✔)
import { simulatedMessages, fill, simActive, makeAiFetch } from '../../supabase/functions/_shared/ia_simulada.ts'
const ok = (n: string, c: boolean) => console.log((c ? '✔ ' : '✘ ') + n)
ok('solo activa con ai_mode y entorno', simActive({ ai_mode: 'simulada', entorno: 'simulador' }) && !simActive({ ai_mode: 'simulada' }) && !simActive({}))
const t = (p: string) => simulatedMessages({ messages: [{ role: 'user', content: p }] }).content[0].text
const fit = JSON.parse(t('Responde SOLO con un objeto JSON con esta forma:\n{"score": número, "summary": "", "meets": [], "missing": [], "check": []}'))
ok('calce: puntaje 0-100 y listas', fit.score >= 0 && fit.score <= 100 && fit.meets.length > 0)
ok('preguntas', JSON.parse(t('Responde SOLO con un arreglo JSON de objetos: [{"q":"pregunta","why":"x"}]')).length === 5)
const cv = JSON.parse(t('Currículum:\n<<<\nMaría Prueba\nVendedora con 3 años\n>>>\nResponde SOLO con un objeto JSON con esta forma exacta:\n{"headline": "", "has_experience": true}'))
ok('CV: titular desde el CV', cv.headline === 'María Prueba' && cv.experiences.length === 1)
ok('habilidades', JSON.parse(t('Responde solo con un arreglo JSON de textos, por ejemplo ["Excel","Atención al cliente"].')).length === 4)
ok('requisitos', JSON.parse(t('por ejemplo [{"text":"Licencia clase B","essential":true}].')).length >= 3)
ok('sesgos: lista vacía', t('[{"text":"frase","why":"motivo","suggestion":"alternativa"}]') === '[]')
ok('texto libre marcado', t('Redacta una descripción').startsWith('[Simulado]'))
const schema = { type: 'object', properties: { veredicto: { type: 'string', enum: ['recomendado', 'con_observaciones'] }, fortalezas: { type: 'array', minItems: 1, maxItems: 6, items: { type: 'object', properties: { titulo: { type: 'string' }, texto: { type: 'string' } } } }, nota: { type: 'integer', minimum: 1, maximum: 5 } } }
const r = simulatedMessages({ system: 'Entrega tu respuesta únicamente llamando a la herramienta entregar_informe.', tools: [{ name: 'entregar_informe', input_schema: schema }], messages: [{ role: 'user', content: [{ type: 'text', text: 'x' }] }] })
const inp = (r.content[0] as any).input
ok('informe por herramienta con esquema', r.content[0].type === 'tool_use' && ['recomendado', 'con_observaciones'].includes(inp.veredicto) && inp.fortalezas.length >= 1 && inp.nota >= 1 && inp.nota <= 5)
const help = simulatedMessages({ system: 'x', tools: [{ name: 'crear_reporte', input_schema: { type: 'object' } }], messages: [{ role: 'user', content: '¿cómo publico?' }] })
ok('asistente de ayuda responde texto', help.content[0].type === 'text')
ok('costo 0', r.usage.input_tokens === 0 && r.usage.output_tokens === 0)
let real = 0; const orig = globalThis.fetch; (globalThis as any).fetch = () => { real++; return Promise.resolve(new Response('{}')) }
const f1 = makeAiFetch(() => true); await f1('https://api.anthropic.com/v1/messages', { body: '{"messages":[]}' })
const f2 = makeAiFetch(() => false); await f2('https://api.anthropic.com/v1/messages', { body: '{}' })
ok('en simulado no sale a Anthropic; fuera de simulado sí', real === 1); (globalThis as any).fetch = orig
