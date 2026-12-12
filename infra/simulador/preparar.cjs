// Genera el SQL de configuración del simulador con su referencia y dirección web, tras validar que no son de producción.
//   SIM_SUPABASE_URL=https://<ref>.supabase.co SIM_WEB_URL=https://... node infra/simulador/preparar.cjs > /tmp/config.sql
// El SQL resultante se aplica en el proyecto vinka-simulator (nunca en producción: el propio SQL también lo rechaza).
const fs = require('fs')
const path = require('path')
const { assertSimulator } = require('./guard.cjs')
assertSimulator()
const ref = process.env.SIM_SUPABASE_URL.match(/^https:\/\/([a-z]{20})\.supabase\.co/)[1]
const web = process.env.SIM_WEB_URL
if (!web || !/^https:\/\/[\w.-]+$/.test(web)) { console.error('Falta SIM_WEB_URL (https://… sin barra final)'); process.exit(2) }
const sql = fs.readFileSync(path.join(__dirname, 'config_simulador.sql'), 'utf8').replaceAll('__SIM_REF__', ref).replaceAll('__SIM_APP_URL__', web)
process.stdout.write(sql)
