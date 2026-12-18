import { useRef, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { useCart } from '../../context/CartContext'
import { previewLegacy, readLegacy, recoverLegacy, type Preview } from '../../api/legacyCart'

const money = new Intl.NumberFormat('es-AR', {
  style: 'currency', currency: 'ARS', minimumFractionDigits: 0, maximumFractionDigits: 2,
}).format

export function LegacyCart() {
  const { user } = useAuth()
  const cart = useCart()
  const dialog = useRef<HTMLDialogElement>(null)
  const [selection, setSelection] = useState(() => user ? readLegacy(user.id) : null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [collapsed, setCollapsed] = useState(false)
  if (!user || !selection) return null

  const userId = user.id
  const local = selection
  const stale = preview && preview.version !== cart.version
  const available = preview?.items.some(line => line.cantidad_final > 0)
  const partial = preview?.items.some(line => line.cantidad_final < line.cantidad)
  const button = 'rounded-lg bg-black px-4 py-3 text-sm font-bold text-white disabled:opacity-50'

  async function review() {
    if (busy) return
    setBusy(true)
    setError('')
    setPreview(null)
    if (!dialog.current?.open) dialog.current?.showModal()
    try {
      setPreview(await previewLegacy(local, userId, cart.version))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No pudimos revisar la selección.')
      void cart.refresh()
    } finally {
      setBusy(false)
    }
  }

  async function confirm() {
    if (!preview?.version_importes || stale || busy || cart.saving) return
    setBusy(true)
    setError('')
    try {
      await recoverLegacy(local, userId, preview)
      dialog.current?.close()
      setSelection(readLegacy(userId))
      setCollapsed(true)
      cart.openCart()
    } catch (err) {
      setPreview(null)
      setError(err instanceof Error && err.name !== 'TypeError' ? err.message :
        'Se interrumpió la conexión. Conservamos la selección en este dispositivo. Revisá tu carrito antes de reintentar.')
    } finally {
      void cart.refresh()
      setBusy(false)
    }
  }

  return (
    <section className="mx-auto max-w-3xl px-4 py-2 text-sm">
      {collapsed ? (
        <button className="py-2 underline" disabled={cart.loading || cart.saving} onClick={review}>
          Revisar selección anterior de este dispositivo
        </button>
      ) : (
        <div className="rounded-xl border border-stone-200 bg-stone-50 p-4">
          <strong>Encontramos una selección anterior en este dispositivo</strong>
          <p className="mt-1 text-stone-700">Si compartís el dispositivo, revisala solo si es tuya. No se agregó nada a tu cuenta.</p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button className={button} disabled={cart.loading || cart.saving} onClick={review}>Revisar productos</button>
            <button className="py-2 underline" onClick={() => setCollapsed(true)}>Continuar sin recuperar</button>
          </div>
        </div>
      )}
      <dialog ref={dialog} aria-labelledby="recovery-title"
        onCancel={event => { if (busy) event.preventDefault() }}
        className="fixed inset-0 m-auto max-h-[85dvh] w-[92vw] max-w-lg overflow-y-auto rounded-2xl bg-white p-5 text-sm text-stone-900 backdrop:bg-black/50">
        <h2 id="recovery-title" className="text-xl font-bold">Recuperar productos</h2>
        <p className="mt-2">Cuenta de {user.nombre} · {user.email}</p>
        <p className="mt-2">Para cada talle se conserva la cantidad mayor, según disponibilidad. Guardar no reserva stock.</p>
        {busy && <p role="status" className="my-4">Verificando el carrito…</p>}
        {(error || stale) && <p role="alert" className="my-3 bg-amber-50 p-3">{error || 'Cambió tu carrito. Revisalo nuevamente.'}</p>}
        {preview && !stale && (
          <>
            <ul className="my-4 divide-y divide-stone-200">
              {preview.items.map(line => (
                <li className="py-3" key={line.producto_id + '-' + line.talle}>
                  <strong>{line.nombre} · Talle {line.talle}</strong>
                  <p>Dispositivo {line.cantidad} · Cuenta {line.cantidad_cuenta}</p>
                  <p className="font-semibold">Cantidad final {line.cantidad_final}
                    {line.precio_unitario && ' · ' + money(Number(line.precio_unitario)) + ' c/u'}
                  </p>
                  {line.cantidad_final < line.cantidad && <p className="text-amber-900">Disponibilidad insuficiente</p>}
                </li>
              ))}
            </ul>
            {available && <p className="font-bold">Total del carrito completo · {money(Number(preview.total))}</p>}
            {partial && <p className="mt-2">Las selecciones incompletas quedarán en este dispositivo para revisarlas desde esta cuenta.</p>}
          </>
        )}
        <div className="mt-5 flex flex-wrap items-center gap-3">
          {error || stale ? (
            <button className={button} disabled={busy || cart.saving} onClick={review}>Volver a revisar</button>
          ) : available && (
            <button className={button} disabled={busy || cart.saving} onClick={confirm}>Confirmar recuperación</button>
          )}
          <button disabled={busy} className="py-3 underline" onClick={() => dialog.current?.close()}>Cancelar</button>
        </div>
      </dialog>
    </section>
  )
}
