// Falla transitoria al cargar (servidor caído, sin conexión): distinta de «no hay» o «no está disponible».
// stale: se muestra sobre datos anteriores válidos («lo que ves puede no estar al día»).
export function LoadError({ what, onRetry, compact = false, stale = false }) {
  if (compact || stale) return (
    <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-[#F4C7C3] bg-[#FEF3F2] px-3 py-2 text-[13px] leading-snug text-[#7A1E14]" data-testid="load-error">
      <span><b>No pudimos {stale ? 'actualizar' : 'cargar'} {what}.</b>{stale ? ' Mostramos lo último que cargamos.' : ''}</span>
      <button type="button" onClick={onRetry} className="btn-sm h-9 shrink-0 border border-[#E4A8A1] bg-white px-3 text-[#7A1E14]">Reintentar</button>
    </div>
  )
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-[#F4C7C3] bg-[#FEF3F2] p-5 text-[15px] text-[#7A1E14]" data-testid="load-error">
      <p><b>No pudimos cargar {what}.</b> Puede ser un problema de conexión o del servidor. Inténtalo de nuevo en unos segundos.</p>
      <button type="button" onClick={onRetry} className="btn-sm h-10 gap-1.5 border border-[#E4A8A1] bg-white px-4 text-[#7A1E14]">Reintentar</button>
    </div>
  )
}
