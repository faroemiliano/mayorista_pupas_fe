import { cartLimit } from '../../utils/cartLimit'
import { Link } from 'react-router-dom'
import { productImageAsset } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useCart } from '../../context/CartContext'
import { useShoppingTools } from '../../context/ShoppingToolsContext'
import type { Product } from '../../types/catalog'
import { formatCurrency } from '../../utils/currency'
import { isNewProduct } from '../../utils/product'

export function CompactProductCard({ product }: { product: Product }) {
  const { user } = useAuth()
  const cart = useCart()
  const firstSize = product.talles?.find(size => size.disponible > 0)?.talle
  const { remaining, message } = cartLimit(cart.items, product, firstSize)
  const tools = useShoppingTools()
  const image = product.imagen_url ? productImageAsset(product.imagen_url, `/api/productos/${product.id}/imagen`, 180) : null
  const productPath = `/producto/${product.id}/${product.slug || 'producto'}`
  const isNew = isNewProduct(product)

  return <article className="relative grid min-h-34 grid-cols-[92px_1fr] overflow-hidden border border-neutral-200 bg-white">
    <Link to={productPath} onClick={() => tools.view(product)} className="relative block min-h-34 overflow-hidden bg-neutral-100 no-underline">
      {isNew && <span className="absolute left-2 top-2 z-10 bg-black px-2 py-1 text-[7px] font-extrabold uppercase tracking-[.16em] text-white">Nuevo</span>}
      {image ? <img className="absolute inset-0 h-full w-full object-cover" src={image} alt={product.nombre} loading="lazy" decoding="async"/> : <span className="grid h-full place-items-center text-3xl">👙</span>}
    </Link>
    <div className="flex min-w-0 flex-col p-3 pr-9">
      {user && <button type="button" className="absolute right-2 top-2 grid size-7 place-items-center text-base text-neutral-700" onClick={() => tools.toggleFavorite(product)} aria-label={tools.isFavorite(product.id) ? 'Quitar de favoritos' : 'Agregar a favoritos'}>{tools.isFavorite(product.id) ? '♥' : '♡'}</button>}
      <small className="truncate text-[8px] font-bold uppercase tracking-[.14em] text-neutral-400">{product.marca?.nombre || product.categoria?.nombre || 'Marca propia'}</small>
      <Link to={productPath} onClick={() => tools.view(product)} className="mt-1 line-clamp-2 font-serif text-base font-semibold leading-tight text-neutral-900 no-underline">{product.nombre}</Link>
      {product.precio_mayorista && <strong className="mt-2 text-xs">{formatCurrency(Number(product.precio_mayorista))}</strong>}
      {user && message && <small className="my-1 text-xs text-neutral-600">Talle {firstSize} · {message}</small>}
      {user && <button type="button" className="mt-auto w-fit bg-black px-3 py-1.5 text-[8px] font-bold uppercase tracking-wider text-white disabled:bg-neutral-300" disabled={cart.loading || !remaining || !product.tiene_stock || !product.precio_mayorista} onClick={() => cart.addItem(product, 1, firstSize)}>{!product.tiene_stock || !firstSize ? 'Sin stock' : remaining ? 'Agregar' : 'Límite alcanzado'}</button>}
    </div>
  </article>
}
