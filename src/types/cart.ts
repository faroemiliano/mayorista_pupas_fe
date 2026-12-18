import type { Product } from './catalog'

export type CartItem = {
  product: Pick<Product, "id" | "nombre" | "imagen_url" | "talles" | "stock_disponible">
  quantity: number
  talle: string
}

export type CartCalculationItem = {
  producto_id: number
  dux_codigo: string
  nombre: string
  slug: string
  imagen_url: string | null
  cantidad: number
  talle: string
  precio_mayorista: string
  precio_unitario: string
  subtotal_sin_descuento: string
  descuento_aplicado: string
  subtotal: string
}

export type CartCalculation = {
  version_importes: string
  items: CartCalculationItem[]
  cantidad_productos_diferentes: number
  cantidad_unidades: number
  aplica_precio_24_productos: boolean
  faltantes_para_precio_24: number
  subtotal_sin_descuento: string
  descuento_aplicado: string
  total: string
}
