const { jsPDF } = require('jspdf')
const models = ['chatgpt', 'claude', 'gemini']
function pdf(m, history, opinions, rows, day) {
  const d = new jsPDF(),
    navy = '#142D46',
    teal = '#006C65'
  function text(t, x, y, size = 11, color = navy, bold = false) {
    d.setFont('helvetica', bold ? 'bold' : 'normal')
      .setFontSize(size)
      .setTextColor(color)
      .text(String(t), x, y)
  }
  function start(title) {
    d.setFillColor(navy).rect(0, 0, 210, 34, 'F')
    text('VINKA   /   ATS Y CONSULTORES', 15, 13, 10, '#83E3C7', true)
    text(m.jornada + '    |    Día ' + day + ' de 30', 145, 13, 10, '#FFFFFF')
    text(title, 15, 26, 19, '#FFFFFF', true)
    text(
      'SIMULACIÓN   /   Datos ficticios     •     Uso privado',
      15,
      286,
      9,
      teal,
    )
    text(d.getNumberOfPages(), 189, 286)
  }
  const failed = rows.filter(
    (r) => !['terminada', 'omitida'].includes(r.status),
  )
  start('Informe ejecutivo diario')
  text(
    !rows.length
      ? 'Sin operaciones registradas'
      : failed.length
        ? failed.length + ' operaciones requieren revisión'
        : 'Jornada sin fallos registrados',
    15,
    48,
    15,
    teal,
    true,
  )
  text(
    rows.filter((r) => r.status !== 'sin ejecutar').length +
      ' acciones registradas   /   ' +
      (m.usuarios_activos_dia || 0) +
      ' usuarios activos   /   ' +
      m.cv_dia +
      ' fichas nuevas',
    15,
    58,
  )
  const prev = history.find(
    (x) => x.jornada === require('./plan.cjs').dateAt(m.jornada, -1),
  )?.datos
  const keys = {
    empresas: 'Empresas',
    consultoras: 'Consultoras',
    consultores: 'Consultores',
    procesos: 'Procesos',
    procesos_cerrados: 'Procesos cerrados',
    cv: 'Fichas externas',
    entrevistas: 'Entrevistas creadas',
    informes: 'Informes',
    contrataciones: 'Contrataciones',
  }
  text('Indicador', 17, 74, 11, teal, true)
  text('Ayer', 112, 74)
  text('Acumulado', 151, 74)
  Object.entries(keys).forEach(([k, v], i) => {
    const y = 85 + i * 10
    if (i % 2 === 0) d.setFillColor('#EDF4F5').rect(15, y - 6, 177, 9, 'F')
    text(v, 17, y)
    text(prev?.[k] ?? 'N/E', 112, y)
    text(m[k] ?? 'N/E', 152, y, 11, navy, true)
  })
  text('Fichas incorporadas por jornada', 15, 182, 13, teal, true)
  const series = history.slice(-7),
    max = Math.max(1, ...series.map((x) => x.datos.cv_dia))
  series.forEach(({ datos, jornada }, i) => {
    const h = (datos.cv_dia / max) * 28,
      x = 17 + 25 * i
    if (h) d.setFillColor(teal).rect(x, 224 - h, 16, h, 'F')
    text(datos.cv_dia, x, 220 - h, 10)
    text(jornada.slice(5), x, 230, 9)
  })
  text(
    'Las fichas importadas no equivalen a PDF leídos ni a demanda comercial real.',
    15,
    246,
    10,
  )
  text(
    'IA de Vinka simulada. Costos reales y cuotas personales sin medición.',
    15,
    254,
    10,
  )
  text(
    'Objetivo de capacidad por asistente    80 % Vinka   /   20 % uso personal',
    15,
    262,
    10,
  )
  d.addPage()
  start('Operaciones y opiniones independientes')
  let y = 47
  function para(s, b = false) {
    d.setFontSize(11).setFont('helvetica', b ? 'bold' : 'normal')
    for (const line of d.splitTextToSize(String(s), 174)) {
      if (y > 272) {
        d.addPage()
        start('Continuación')
        y = 47
      }
      text(line, 16, y, 11, b ? teal : navy, b)
      y += 6
    }
    y += 2
  }
  const missing = rows.filter((r) => r.status === 'sin ejecutar').length
  const recovered = rows.filter((r) => r.detail?.conciliada).length
  para(
    'Sin ejecutar: ' +
      missing +
      '   /   Pendientes de conciliación: ' +
      (failed.length - missing) +
      '   /   Conciliadas: ' +
      recovered,
    true,
  )
  for (const action of new Set(rows.map((r) => r.action))) {
    const group = rows.filter((r) => r.action === action)
    const ms = group
      .filter((r) => r.status === 'terminada' && !r.detail?.conciliada)
      .map((r) => r.detail?.ms)
      .filter(Number.isFinite)
      .sort((a, b) => a - b)
    para(
      action +
        '   /   ' +
        group.length +
        ' acciones, ' +
        group.filter((r) => !['terminada', 'omitida'].includes(r.status))
          .length +
        ' pendientes o fallidas, ' +
        group.filter((r) => r.status === 'omitida').length +
        ' no evaluables. P90 ' +
        (ms.length >= 10
          ? ms[Math.ceil(0.9 * ms.length) - 1] + ' ms'
          : 'N/E (menos de 10 tiempos)'),
    )
  }
  for (const reason of new Set(
    rows
      .filter((r) => r.status === 'omitida')
      .map((r) => r.detail?.no_evaluable),
  ))
    para('N/E · ' + (reason || 'Acción omitida'))
  for (const r of failed)
    para(
      r.key +
        '  ·  ' +
        r.status +
        '  ' +
        (r.error || '') +
        '  ' +
        (r.detail?.files || []).join(' '),
    )
  for (const model of models) {
    const o = opinions.find((x) => x.assistant === model)
    para(
      model.toUpperCase() + (o ? '' : '   /   Sin evaluación disponible'),
      true,
    )
    if (!o) continue
    para(o.resumen)
    for (const [k, v] of Object.entries(o.notas || {}))
      para(k.replaceAll('_', ' ') + '   ' + v.nota + '/10   ' + v.justificacion)
    for (const k of [
      'recomendaciones',
      'prioridades',
      'desacuerdos',
      'consumo',
    ])
      if (o[k]) para(k + '   ' + o[k])
  }
  for (const k of new Set(
    opinions.flatMap((x) => Object.keys(x.notas || {})),
  )) {
    const ns = opinions.map((o) => o.notas?.[k]?.nota).filter(Number.isFinite)
    if (Math.max(...ns) - Math.min(...ns) > 2)
      para('Diferencia superior a dos puntos en ' + k, true)
  }
  return Buffer.from(d.output('arraybuffer'))
}
module.exports = { pdf }
