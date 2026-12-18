import type { CartItem } from '../types/cart'

export function cartLimit(items: CartItem[], product: CartItem['product'], talle?: string) {
  const line = items.find(item => item.product.id === product.id && item.talle === talle)
  const inCart = line?.quantity ?? 0
  const available = product.talles?.find(size => size.talle === talle)?.disponible ?? 0
  const savedStock = line?.product.talles.find(size => size.talle === talle)?.disponible
  const remaining = Math.max(0, Math.min(available, savedStock ?? available) - inCart)
  const message = inCart
    ? `Ya tenés ${inCart} en tu carrito de este talle. ` +
      (remaining ? `Podés agregar ${remaining} más.` : 'Alcanzaste el límite disponible.')
    : ''
  return { available, remaining, message }
}
