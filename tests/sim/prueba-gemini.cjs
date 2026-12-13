// Prueba autorizada de un solo envío. Sin conexión a Supabase ni archivo de respuestas.
const { request, covers } = require('../../sim/gemini.cjs')
async function main() {
  const images = covers(process.env.SIM_COVERS)
  if (images.length !== 2) throw Error('Faltan portadas')
  const opinion = await request({
    key: process.env.GEMINI_API_KEY,
    images,
    m: { usuarios_activos_dia: 2, cv_dia: 5, procesos_nuevos_dia: 2 },
    rows: [{ action: 'importar', status: 'terminada' }],
  })
  console.log(
    'Prueba Gemini válida. Criterios:',
    Object.keys(opinion.notas).length,
    opinion.consumo,
  )
}
main().catch((e) => {
  console.error(
    /^(HTTP [0-9]{3}|Cuota agotada|Sin clave|Faltan portadas)$/.test(e.message)
      ? e.message
      : 'No se pudo validar Gemini',
  )
  process.exitCode = 1
})
