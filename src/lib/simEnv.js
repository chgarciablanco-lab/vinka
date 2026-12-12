// Entorno de simulación (VINKA Simulator): se reconoce por el proyecto Supabase al que apunta la web.
// En producción esto es siempre false y nada de lo que depende de SIM se activa.
export const SIM_REF = 'invhedpvxkjdykyobgon'
export const isSimUrl = (url) => typeof url === 'string' && url.includes(SIM_REF)
export const SIM = isSimUrl(import.meta.env.VITE_SUPABASE_URL)
// Llave pública de avisos del simulador (la privada está solo en la base del simulador)
export const SIM_VAPID_PUBLIC = 'BBPiu2QhSe3yD7c8wASdWP24lJj7cMLV2TsN4gsIXgjBaq3h6MUiDNNDxoW92LrTTf_C7kUksnDD1-QAYMj3ne0'
