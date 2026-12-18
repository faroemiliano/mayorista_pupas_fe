import { useCart } from '../../context/CartContext'
import type { StockProblem } from '../../utils/stockProblems'

export function StockWarnings({ issues }: { issues: StockProblem[] }) {
  const cart = useCart()
  return (
    <section role="alert" className="mx-5 my-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
      <strong className="block text-base">Cambió la disponibilidad de tu carrito</strong>
      <p className="mt-1">El stock se reserva únicamente al confirmar el pedido. Revisá las cantidades para actualizar el total de tu compra.</p>
      <ul className="mt-3 divide-y divide-amber-200">
        {issues.map(({ id, name, size, requested, available }) => (
          <li key={JSON.stringify([id, size])} className="py-3">
            <strong>{name} · {size === null ? 'Todos los talles' : `Talle ${size}`}</strong>
            <p>
              Pediste {requested} {requested === 1 ? 'unidad' : 'unidades'}.{' '}
              {available === 0
                ? 'Agotado por el momento.'
                : available === 1 ? 'Queda 1 disponible.' : `Quedan ${available} disponibles.`}
            </p>
            {size === null ? (
              <p>Reducí la cantidad entre los talles que prefieras.</p>
            ) : (
              <div className="mt-2 flex flex-wrap gap-2">
                {available > 0 && (
                  <button type="button" disabled={cart.saving}
                    className="min-h-10 rounded-lg bg-black px-3 text-xs font-bold text-white disabled:opacity-50"
                    onClick={() => cart.updateQuantity(id, size, available)}>
                    Cambiar a {available} {available === 1 ? 'unidad' : 'unidades'}
                  </button>
                )}
                <button type="button" disabled={cart.saving}
                  className="min-h-10 rounded-lg border border-amber-400 px-3 text-xs font-bold disabled:opacity-50"
                  onClick={() => cart.removeItem(id, size)}>
                  Quitar talle {size}
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
