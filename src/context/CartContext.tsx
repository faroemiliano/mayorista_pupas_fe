import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { loadCart, saveCart, type SavedCart } from '../api/cart'
import { ApiError } from '../api/client'
import type { CartItem } from '../types/cart'
import { useAuth } from './AuthContext'

type Product = CartItem['product']
type Entry = { product: Product; quantity: number; talle?: string }
type Change = (items: CartItem[]) => CartItem[]
type Value = SavedCart & {
  isOpen: boolean
  totalUnits: number
  saving: boolean
  loading: boolean
  error: string
  refresh: () => void
  addItem: (product: Product, quantity: number, talle?: string) => void
  addMany: (items: Entry[]) => void
  updateQuantity: (id: number, talle: string, quantity: number) => void
  removeItem: (id: number, talle: string) => void
  clearCart: () => void
  openCart: () => void
  closeCart: () => void
}

const Context = createContext<Value | null>(null)

function addEntries(items: CartItem[], entries: Entry[]) {
  const result = [...items]
  for (const { product, quantity, talle: requested } of entries) {
    const size = requested
      ? product.talles.find(s => s.talle === requested)
      : product.talles.find(s => s.disponible > 0)
    if (!size || size.disponible < 1 || !Number.isInteger(quantity) || quantity < 1) continue
    const index = result.findIndex(x => x.product.id === product.id && x.talle === size.talle)
    const current = result[index]?.quantity ?? 0
    // No reducir silenciosamente una selección anterior si bajó el stock.
    if (current >= size.disponible) continue
    const line = { product, talle: size.talle, quantity: Math.min(current + quantity, size.disponible) }
    if (index < 0) result.push(line)
    else result[index] = line
  }
  return result
}

export function CartProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  // Al cambiar de cuenta se descartan también el resumen y los pedidos en pantalla.
  return <AccountCart key={user?.id ?? 'guest'} userId={user?.id}>{children}</AccountCart>
}

function AccountCart({ userId, children }: { userId?: number; children: ReactNode }) {
  const [isOpen, setOpen] = useState(false)
  const [cart, setCart] = useState<SavedCart>({ version: 0, items: [] })
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(Boolean(userId))
  const [error, setError] = useState('')
  const saved = useRef<SavedCart | null>(null)
  const changes = useRef<Change[]>([])
  const writing = useRef(false)
  const reading = useRef<Promise<void> | null>(null)
  const active = useRef(true)

  const refresh = useCallback(async () => {
    if (!userId || writing.current) return
    if (reading.current) return reading.current
    const request = loadCart(userId).then(remote => {
      if (!active.current || (writing.current && saved.current)) return
      saved.current = remote
      setCart(remote)
      setError('')
    }).catch(() => {
      setError('No pudimos actualizar el carrito. Volvé a intentarlo.')
    }).finally(() => {
      reading.current = null
      setLoading(false)
    })
    reading.current = request
    return request
  }, [userId])

  useEffect(() => {
    active.current = true
    if (isOpen || !saved.current) void refresh()
    const focus = () => { if (document.visibilityState === 'visible') void refresh() }
    window.addEventListener('focus', focus)
    document.addEventListener('visibilitychange', focus)
    const timer = isOpen && userId ? window.setInterval(focus, 30000) : undefined
    return () => {
      active.current = false
      window.removeEventListener('focus', focus)
      document.removeEventListener('visibilitychange', focus)
      window.clearInterval(timer)
    }
  }, [isOpen, refresh, userId])

  // Agrupar clics rápidos y escribir en orden. Una versión obsoleta nunca
  // reemplaza el carrito que acaba de guardar otro dispositivo.
  async function change(edit: Change) {
    if (!userId || !active.current) return
    changes.current.push(edit)
    setSaving(true)
    if (saved.current) setCart(current => ({ ...current, items: edit(current.items) }))
    if (writing.current) return
    writing.current = true
    try {
      await reading.current
      if (!saved.current) saved.current = await loadCart(userId)
      while (active.current && changes.current.length) {
        const base = saved.current
        const items = changes.current.splice(0).reduce((lines, fn) => fn(lines), base.items)
        const next = await saveCart(userId, base.version, items)
        saved.current = next
        if (!changes.current.length) setCart(next)
      }
      setError('')
    } catch (err) {
      try {
        saved.current = await loadCart(userId)
        setCart(saved.current)
      } catch {
        saved.current = null
      }
      changes.current = []
      setError(err instanceof ApiError && err.status === 409
        ? err.message
        : 'No pudimos verificar el guardado. Actualizá el carrito y revisá las cantidades.')
    } finally {
      writing.current = false
      setSaving(false)
    }
  }

  function addMany(entries: Entry[]) {
    if (!userId) return
    setOpen(true)
    void change(items => addEntries(items, entries))
  }

  const value: Value = {
    ...cart, isOpen, saving, loading, error, refresh,
    totalUnits: cart.items.reduce((sum, item) => sum + item.quantity, 0),
    addItem: (product, quantity, talle) => addMany([{ product, quantity, talle }]),
    addMany,
    updateQuantity(id, talle, quantity) {
      if (!Number.isInteger(quantity) || quantity < 1) return
      void change(items => items.map(item => {
        if (item.product.id !== id || item.talle !== talle) return item
        const max = item.product.talles.find(x => x.talle === talle)?.disponible ?? 0
        return max > 0 ? { ...item, quantity: Math.min(quantity, max) } : item
      }))
    },
    removeItem: (id, talle) => void change(items => items.filter(x => x.product.id !== id || x.talle !== talle)),
    clearCart: () => void change(() => []),
    openCart: () => setOpen(true),
    closeCart: () => setOpen(false),
  }
  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function useCart() {
  const value = useContext(Context)
  if (!value) throw new Error('useCart debe utilizarse dentro de CartProvider')
  return value
}
