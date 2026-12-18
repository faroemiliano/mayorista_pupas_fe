import type { CartItem } from '../types/cart'

export type StockProblem = {
  id: number
  name: string
  size: string | null
  requested: number
  available: number
}

type RejectedStock = {
  producto_id: number
  talle: string | null
  disponible: number | string | null
}

// El cálculo puede rechazar la primera línea antes del siguiente refresco
// del carrito. Conservar ese aviso junto con todos los demás faltantes.
export function stockProblems(items: CartItem[], rejected: RejectedStock | null) {
  const issues: StockProblem[] = []
  const totals = new Map<number, { name: string; requested: number; afterAdjustments: number; stock: number }>()
  for (const { product, talle, quantity } of items) {
    const { id, nombre: name } = product
    const total = totals.get(id) ?? {
      name, requested: 0, afterAdjustments: 0, stock: Number(product.stock_disponible),
    }
    let available = product.talles.find(size => size.talle === talle)?.disponible ?? 0
    if (rejected?.producto_id === id) {
      const limit = Math.max(0, Math.floor(Number(rejected.disponible)))
      if (rejected.talle === talle) available = Math.min(available, limit)
      if (rejected.talle === null) total.stock = limit
    }
    if (quantity > available) {
      issues.push({ id, name, size: talle, requested: quantity, available })
    }
    total.requested += quantity
    total.afterAdjustments += Math.min(quantity, available)
    totals.set(id, total)
  }

  for (const [id, { name, requested, afterAdjustments, stock }] of totals) {
    // No elegir por la clienta qué talle reducir si el límite es compartido.
    if (afterAdjustments > stock) {
      issues.push({ id, name, size: null, requested, available: stock })
    }
  }
  return issues
}
