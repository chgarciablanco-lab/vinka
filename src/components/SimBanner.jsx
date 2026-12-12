import { SIM } from '../lib/simEnv'

// Franja permanente que distingue el simulador de la plataforma comercial. Solo existe en el entorno de simulación.
export function SimBanner() {
  if (!SIM) return null
  return (
    <>
      <style>{`:root{--sim-h:calc(22px + env(safe-area-inset-top))}
body{padding-top:var(--sim-h)}
.sticky.top-0,.fixed.top-0:not([data-testid=sim-banner]){top:var(--sim-h)!important}`}</style>
      <div role="note" aria-label="Entorno de simulación con datos ficticios" data-testid="sim-banner"
        className="pointer-events-none fixed inset-x-0 top-0 z-[10000] flex items-end justify-center bg-[#1F1235] text-[11px] font-bold tracking-wide text-white"
        style={{ height: 'var(--sim-h)', paddingBottom: 4 }}>
        ENTORNO DE SIMULACIÓN · DATOS FICTICIOS
      </div>
    </>
  )
}
