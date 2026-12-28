import type { Product } from '../types/catalog'

const pixelId = '3208183692718682'
type Pixel = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void
  queue: unknown[][]
  push: Pixel
  loaded: boolean
  version: string
}

declare global {
  interface Window {
    fbq?: Pixel
    _fbq?: Pixel
  }
}

let loading: Promise<Pixel> | undefined
let initialized = false
let active = false
let page = ''
let viewedProduct: number | undefined

function loadPixel(): Promise<Pixel> {
  if (window.fbq && !loading) loading = Promise.resolve(window.fbq)
  return loading ??= new Promise((resolve, reject) => {
    const fbq = function dispatch(...args: unknown[]) {
      if (fbq.callMethod) fbq.callMethod(...args)
      else fbq.queue.push(args)
    } as Pixel
    fbq.queue = []
    fbq.version = '2.0'
    fbq.loaded = true
    fbq.push = fbq
    window.fbq = window._fbq = fbq
    const script = document.createElement('script')
    script.async = true
    script.src = 'https://connect.facebook.net/en_US/fbevents.js'
    script.onload = () => resolve(fbq)
    script.onerror = () => reject(new Error('Meta Pixel no disponible'))
    document.head.appendChild(script)
  })
}

// Durante la carga no encolamos visitas. Si cambia la pantalla o el permiso,
// se descarta la vista anterior antes de inicializar el píxel.
export function startMetaPage() {
  const href = location.pathname + location.search
  let cancelled = false
  void loadPixel().then(fbq => {
    if (cancelled || location.pathname + location.search !== href) return
    if (!initialized) {
      fbq('set', 'autoConfig', false, pixelId)
      fbq('init', pixelId)
      initialized = true
    }
    if (!active) fbq('consent', 'grant')
    active = true
    if (page === href) return
    page = href
    viewedProduct = undefined
    fbq('trackSingle', pixelId, 'PageView')
  }).catch(() => { /* Un bloqueador de anuncios no debe interrumpir la tienda. */ })
  return () => {
    cancelled = true
    page = ''
    viewedProduct = undefined
  }
}

export function stopMetaPixel() {
  if (!active) return
  active = false
  try { window.fbq?.('consent', 'revoke') } catch { /* Script externo bloqueado. */ }
}

export function trackMetaProduct(product: Product) {
  const href = location.pathname + location.search
  let cancelled = false
  void loading?.then(fbq => {
    if (cancelled || !active || page !== href || location.pathname + location.search !== href || viewedProduct === product.id) return
    viewedProduct = product.id
    const price = Number(product.precio_mayorista)
    fbq('trackSingle', pixelId, 'ViewContent', {
      content_type: 'product',
      content_ids: [String(product.id)],
      content_name: product.nombre,
      ...(Number.isFinite(price) && price > 0 ? { value: price, currency: 'ARS' } : {}),
    })
  }).catch(() => { /* La ficha funciona aunque no esté disponible Meta. */ })
  return () => { cancelled = true }
}
