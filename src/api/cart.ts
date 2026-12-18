import { apiGet, apiPost, apiPut } from './client'
import type { CartCalculation, CartItem } from '../types/cart'

export function calculateCart(items: CartItem[]) {
  return apiPost<CartCalculation>('/api/carrito/calcular', {
    items: items.map((item) => ({
      producto_id: item.product.id,
      talle: item.talle,
      cantidad: item.quantity,
    })),
  })
}

export type SavedCart = { version: number; items: CartItem[] }
type ResponseCart = {
  usuario_id: number
  version: number
  items: Array<{
    producto_id: number
    nombre: string
    stock_disponible: number
    imagen_url: string | null
    talles: CartItem['product']['talles']
    talle: string
    cantidad: number
  }>
}

function readCart(data: ResponseCart, userId: number): SavedCart {
  if (data.usuario_id !== userId) throw new Error('Cambió la sesión')
  return {
    version: data.version,
    items: data.items.map(line => ({
      product: {
        id: line.producto_id, nombre: line.nombre, imagen_url: line.imagen_url,
        talles: line.talles, stock_disponible: String(line.stock_disponible),
      },
      quantity: line.cantidad,
      talle: line.talle,
    })),
  }
}

export async function loadCart(userId: number) {
  return readCart(await apiGet<ResponseCart>('/api/carrito/'), userId)
}

export async function saveCart(userId: number, version: number, items: CartItem[]) {
  const response = await apiPut<ResponseCart>('/api/carrito/', {
    usuario_id: userId,
    version,
    items: items.map(item => ({ producto_id: item.product.id, talle: item.talle, cantidad: item.quantity })),
  })
  return readCart(response, userId)
}
