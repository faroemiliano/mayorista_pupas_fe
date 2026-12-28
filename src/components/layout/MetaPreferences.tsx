import { useState } from 'react'
import type { MetaConsent } from '../../lib/useMetaConsent'

export function MetaPreferences({ choice, choose, notice }: MetaConsent) {
  const [editing, setEditing] = useState(false)
  function save(value: 'yes' | 'no') {
    choose(value)
    setEditing(false)
  }
  return <>
    <button type="button" className="mt-2 text-xs text-[#493b30] underline underline-offset-4"
      onClick={() => setEditing(true)}>Preferencias de publicidad</button>
    {notice && <p role="alert" className="text-xs">{notice}</p>}
    {(!choice || editing) && (
      <section aria-label="Publicidad de Meta" className="fixed inset-x-3 bottom-3 z-[92] mx-auto max-h-[75dvh] max-w-3xl overflow-auto rounded-xl border border-neutral-200 bg-white p-4 text-left text-neutral-900 shadow-xl sm:flex sm:items-center sm:gap-6 sm:p-5">
        <div>
          <strong className="text-sm">Publicidad de Meta</strong>
          <p className="mt-1 text-xs leading-5">
            Si aceptás, usamos cookies y compartimos con Meta identificadores del navegador, visitas, productos y compras pagadas con sus importes para medir y personalizar anuncios. Podés cambiar tu decisión al pie de la tienda.
          </p>
          {choice && <p className="mt-1 text-xs font-semibold">Preferencia actual {choice === 'yes' ? '· Aceptada' : '· Rechazada'}</p>}
        </div>
        <div className="mt-3 flex shrink-0 gap-2 sm:mt-0">
          {(['no', 'yes'] as const).map(value => (
            <button key={value} type="button" onClick={() => save(value)}
              className="min-h-11 flex-1 rounded-lg border border-neutral-500 bg-white px-4 text-sm font-semibold hover:bg-neutral-100">
              {value === 'yes' ? 'Aceptar' : 'Rechazar'}
            </button>
          ))}
        </div>
      </section>
    )}
  </>
}
