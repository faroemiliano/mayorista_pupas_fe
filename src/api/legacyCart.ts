import { apiPost, apiPut } from './client'
import { loadCart } from './cart'

const key = 'pupas-mayorista-cart'
const path = '/api/carrito/recuperacion'
type LocalLine = { recoveryUserId?: number; product: { id: number }; talle: string; quantity: number }
type Line = { producto_id: number; talle: string; cantidad: number }
export type LegacySelection = { raw: string; lines: LocalLine[] }
export type Preview = {
  version: number
  version_importes: string | null
  total: string | null
  items: Array<Line & {
    nombre: string
    cantidad_cuenta: number
    cantidad_final: number
    precio_unitario: string | null
  }>
}

export function readLegacy(userId: number): LegacySelection | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const lines = JSON.parse(raw)
    if (!Array.isArray(lines) || !lines.length) return null
    if (!lines.every(line => (line?.recoveryUserId === undefined || line.recoveryUserId === userId) &&
      Number.isSafeInteger(line?.product?.id) && line.product.id > 0 &&
      typeof line.talle === 'string' && line.talle.trim() &&
      Number.isSafeInteger(line.quantity) && line.quantity > 0)) return null
    return { raw, lines }
  } catch {
    return null
  }
}

function payload(selection: LegacySelection, userId: number, version: number) {
  if (localStorage.getItem(key) !== selection.raw) {
    throw new Error('Cambió la selección en este dispositivo. Actualizá la página.')
  }
  return {
    usuario_id: userId,
    version,
    items: selection.lines.map(line => ({
      producto_id: line.product.id, talle: line.talle.trim(), cantidad: line.quantity,
    })),
  }
}

export function previewLegacy(selection: LegacySelection, userId: number, version: number) {
  return apiPost<Preview>(path, payload(selection, userId, version))
}

export async function recoverLegacy(selection: LegacySelection, userId: number, preview: Preview) {
  const body = payload(selection, userId, preview.version)
  await apiPut(path, { ...body, version_importes: preview.version_importes })
  // Releer tras el commit. Si se corta la conexión, conservar el original.
  const saved = await loadCart(userId)
  if (saved.version !== preview.version + 1 || !preview.items.every(line =>
    !line.cantidad_final || saved.items.some(item => item.product.id === line.producto_id &&
      item.talle === line.talle && item.quantity === line.cantidad_final))) {
    throw new Error('No pudimos verificar las cantidades. Revisá tu carrito antes de volver a intentar.')
  }
  if (localStorage.getItem(key) !== selection.raw) {
    throw new Error('Tu carrito se guardó, pero la selección local cambió. Actualizá la página.')
  }
  // Mantener las líneas no cubiertas con su cantidad original. Al reintentar
  // se compara contra la cantidad ya guardada en la cuenta.
  const remaining = selection.lines
    .filter((line, i) => preview.items[i].cantidad_final < line.quantity)
    .map(line => ({ ...line, recoveryUserId: userId }))
  if (remaining.length) localStorage.setItem(key, JSON.stringify(remaining))
  else localStorage.removeItem(key)
}
