// Falla transitoria al cargar (servidor caído, sin conexión): distinta de «no hay» o «no está disponible»
export function LoadError({ what, onRetry }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-[#F4C7C3] bg-[#FEF3F2] p-5 text-[15px] text-[#7A1E14]">
      <p><b>No pudimos cargar {what}.</b> Puede ser un problema de conexión o del servidor. Inténtalo de nuevo en unos segundos.</p>
      <button type="button" onClick={onRetry} className="btn-sm h-10 gap-1.5 border border-[#E4A8A1] bg-white px-4 text-[#7A1E14]">Reintentar</button>
    </div>
  )
}
