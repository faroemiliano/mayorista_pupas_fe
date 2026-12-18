import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { calculateCart } from "../../api/cart";
import { ApiError, productImageAsset } from "../../api/client";
import { createOrder, recoverOrder } from "../../api/orders";
import { useCart } from "../../context/CartContext";
import type { CartCalculation, CartItem } from "../../types/cart";
import type { Order, OrderCreateData } from "../../types/order";

import { stockProblems } from "../../utils/stockProblems";
import { StockWarnings } from "./StockWarnings";
import { QuantityControl } from "./QuantityControl";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { whatsappUrl } from "../../config/contact";

const formatCurrency = new Intl.NumberFormat("es-AR", {
  style: "currency", currency: "ARS", minimumFractionDigits: 0, maximumFractionDigits: 2,
}).format;

function conflict(error: unknown, code: string) {
  return error instanceof ApiError && error.status === 409 &&
    typeof error.detail === "object" && error.detail !== null &&
    "code" in error.detail && error.detail.code === code;
}

type UnavailableDetail = {
  code: "PRODUCTO_NO_DISPONIBLE";
  message: string;
  producto_id: number;
  talle: string | null;
  disponible: number | string | null;
  solicitada: number | null;
};

function getUnavailableDetail(error: unknown): UnavailableDetail | null {
  if (
    !(error instanceof ApiError) ||
    typeof error.detail !== "object" ||
    error.detail === null ||
    !("code" in error.detail) ||
    error.detail.code !== "PRODUCTO_NO_DISPONIBLE"
  ) {
    return null;
  }
  return error.detail as UnavailableDetail;
}

function needsReview(error: unknown) {
  return conflict(error, "IMPORTES_ACTUALIZADOS") || conflict(error, "CARRITO_MODIFICADO");
}

function forgetAttempt(pendingKey: string, key: string, id: string) {
  if (localStorage.getItem(key) !== id) return;
  localStorage.removeItem(key);
  if (localStorage.getItem(pendingKey) === key) localStorage.removeItem(pendingKey);
}

type Submission = {
  data: OrderCreateData;
  items: CartItem[];
  key: string;
  reviewed: CartCalculation;
  version: number;
  userId: number;
};

export function CartDrawer() {
  const cart = useCart();
  const { user } = useAuth();
  const drawer = useRef<HTMLElement>(null);
  const [snapshot, setReview] = useState<(CartCalculation & { version: number }) | null>(null);
  const lastValid = useRef<CartCalculation | null>(null);
  const [hadSpecialPrice, setHadSpecialPrice] = useState(false);
  const [previous, setPrevious] = useState<CartCalculation | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);
  const calculation = useQuery({
    queryKey: [
      "cart-calculation", user?.id, cart.version,
      cart.items.map((item) => [
        item.product.id, item.talle, item.quantity, item.product.stock_disponible,
        item.product.talles.find(size => size.talle === item.talle)?.disponible,
      ]),
    ],
    queryFn: () => calculateCart(cart.items),
    enabled: cart.isOpen && !cart.saving && cart.items.length > 0,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
  const issues = stockProblems(cart.items, getUnavailableDetail(calculation.error));
  const insufficient = issues.length > 0;
  const blocked = insufficient || calculation.isError || Boolean(cart.error);
  const latest = blocked || cart.saving ? undefined : calculation.data;
  const priceChanged = Boolean(snapshot && latest && snapshot.version_importes !== latest.version_importes);
  const review = snapshot?.version === cart.version && !blocked && !priceChanged ? snapshot : null;
  const submitting = useRef(false);
  const pendingKey = `pupas-pending-order:${user?.id}`;
  const currentKey = user && cart.items.length ? `pupas-order:${user.id}:v${cart.version}` : null;
  const orderMutation = useMutation({
    mutationFn: async ({ data, items, key, reviewed, version, userId }: Submission) => {
      const id = localStorage.getItem(key) ?? crypto.randomUUID();
      localStorage.setItem(key, id);
      localStorage.setItem(pendingKey, key);
      try {
        const order = await createOrder(data, items, id, reviewed.version_importes, version, userId);
        return { order, id };
      } catch (error) {
        if (needsReview(error) || (error instanceof ApiError && [400, 422].includes(error.status))) {
          forgetAttempt(pendingKey, key, id);
          throw error;
        }
        // Si se cortó la respuesta, consultar sin generar una segunda compra.
        const order = await recoverOrder(id).catch(() => null);
        if (order && !(error instanceof ApiError && error.status === 409)) {
          return { order, id };
        }
        throw error;
      }
    },
    onError: (error, { reviewed, key }) => {
      if (currentKey !== key || (!needsReview(error) && !getUnavailableDetail(error))) return;
      setPrevious(reviewed);
      setReview(null);
      drawer.current?.scrollTo(0, 0);
      void cart.refresh();
      if (!conflict(error, "CARRITO_MODIFICADO")) void calculation.refetch();
    },
    onSuccess: ({ order, id }, { key }) => {
      forgetAttempt(pendingKey, key, id);
      setConfirmedOrder(order);
      setReview(null);
      // El servidor ya vació la versión comprada. Nunca borrar cambios posteriores.
      void cart.refresh();
    },
    onSettled: () => { submitting.current = false; },
  });

  // La respuesta puede perderse después de que el servidor vació el carrito.
  const refresh = cart.refresh;
  useEffect(() => {
    if (!cart.isOpen || !user || cart.loading || cart.saving || orderMutation.isPending) return;
    const key = localStorage.getItem(pendingKey);
    if (!key || (currentKey && key !== currentKey)) return;
    const id = localStorage.getItem(key);
    if (!id) return;
    let active = true;
    recoverOrder(id).then((order) => {
      if (!active || submitting.current || localStorage.getItem(key) !== id) return;
      forgetAttempt(pendingKey, key, id);
      setConfirmedOrder(order);
      void refresh();
    }).catch(() => {
      // Reutilizar el intento si la respuesta sigue pendiente.
    });
    return () => { active = false; };
  }, [cart.isOpen, cart.loading, cart.saving, currentKey, pendingKey, user, refresh, orderMutation.isPending]);

  useEffect(() => {
    document.body.style.overflow = cart.isOpen ? "hidden" : "";
    if (!cart.isOpen) {
      setReview(null);
      setPrevious(null);
      setConfirmedOrder(null);
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [cart.isOpen]);

  // Una actualización puede invalidar el resumen sin cambiar la versión
  // del carrito. No volver a habilitar ese resumen cuando se reponga stock.
  useEffect(() => {
    if (!cart.items.length || confirmedOrder) {
      lastValid.current = null;
      setHadSpecialPrice(false);
      setPrevious(null);
      return;
    }
    if (!cart.isOpen || cart.saving || orderMutation.isPending) return;
    if (cart.totalUnits >= 24) setHadSpecialPrice(true);
    if (snapshot && !review) {
      setPrevious(snapshot);
      setReview(null);
      drawer.current?.scrollTo(0, 0);
    } else if (insufficient) {
      const before = lastValid.current;
      if (before) setPrevious(current => current ?? before);
    }
    if (latest && !calculation.isFetching) {
      const before = lastValid.current;
      if (before?.aplica_precio_24_productos && !latest.aplica_precio_24_productos) {
        setPrevious(current => current ?? before);
      }
      lastValid.current = latest;
    }
  }, [cart.isOpen, cart.items.length, cart.totalUnits, cart.saving, confirmedOrder,
      snapshot, review, insufficient, latest, calculation.isFetching, orderMutation.isPending]);

  if (!cart.isOpen) return null;

  // Congelar el resumen evita que una actualización en segundo plano
  // sustituya los valores que la persona está por confirmar.
  const result = review ?? latest;
  const ready = Boolean(!blocked && !cart.saving && latest?.version_importes && !calculation.isFetching);
  const pendingTotal = blocked ? "—" : "Calculando…";
  const lostDiscount = hadSpecialPrice && result && !result.aplica_precio_24_productos;
  const hasDiscount = Boolean(result && Number(result.descuento_aplicado) > 0);
  const profileComplete = Boolean(
    user?.nombre &&
    user.telefono &&
    user.provincia &&
    user.localidad_partido,
  );
  const orderData = (): OrderCreateData | null => {
    if (!user || !profileComplete) return null;
    return {
      cliente_nombre: [user.nombre, user.apellido].filter(Boolean).join(" "),
      cliente_telefono: user.telefono || "",
      cliente_email: user.email,
      provincia: user.provincia || "",
      localidad: user.localidad_partido || "",
      direccion:
        user.domicilio?.trim().length && user.domicilio.trim().length >= 4
          ? user.domicilio.trim()
          : "No informado",
      observaciones: null,
    };
  };

  const confirmOrder = () => {
    const data = orderData();
    if (!user || !ready || !currentKey || !data || !review || submitting.current) return;
    submitting.current = true;
    orderMutation.mutate({ data, items: cart.items, key: currentKey, reviewed: review, version: cart.version, userId: user.id });
  };

  return (
    <div
      className="cart-overlay"
      role="presentation"
      onMouseDown={cart.closeCart}
    >
      <aside
        ref={drawer}
        className="cart-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Tu pedido"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="cart-drawer-header">
          <div>
            <p className="eyebrow">PEDIDO MAYORISTA</p>
            <h2>{!review ? "Tu carrito" : "Resumen de compra"}</h2>
          </div>
          <button
            type="button"
            onClick={cart.closeCart}
            aria-label="Cerrar carrito"
          >
            ×
          </button>
        </div>

        {cart.error && !confirmedOrder && (
          <div role="alert" className="mx-5 my-2 bg-amber-50 p-3 text-sm">
            {cart.error} <button type="button" className="underline" onClick={() => void cart.refresh()}>Actualizar</button>
          </div>
        )}

        {cart.saving && <p role="status" className="mx-5 text-sm">Guardando carrito…</p>}
        {confirmedOrder ? (
          <div className="overflow-y-auto px-5 py-6">
            <div className="text-center">
              <span className="mx-auto grid size-16 place-items-center rounded-full bg-emerald-600 text-3xl text-white shadow-lg shadow-emerald-200">
                ✓
              </span>
              <p className="mt-4 text-[10px] font-extrabold tracking-[3px] text-emerald-700">
                PEDIDO CONFIRMADO
              </p>
              <h3 className="mt-1 text-2xl font-black text-[#171717]">
                ¡Recibimos tu pedido!
              </h3>
              <p className="mx-auto mt-2 max-w-sm text-sm text-gray-500">
                Lo revisaremos y nos comunicaremos con vos para coordinar el
                pago y la entrega.
              </p>
            </div>
            <section className="mt-6 rounded-2xl border border-neutral-200 bg-neutral-50 p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <small className="block text-[10px] font-bold tracking-widest text-[#525252]">
                    NÚMERO DE PEDIDO
                  </small>
                  <strong className="text-xl text-[#111111]">
                    {confirmedOrder.codigo}
                  </strong>
                </div>
                <button
                  className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs font-bold text-[#111111]"
                  type="button"
                  onClick={() =>
                    void navigator.clipboard.writeText(confirmedOrder.codigo)
                  }
                >
                  Copiar
                </button>
              </div>
              <div className="mt-3 flex justify-between border-t border-neutral-300 pt-3 text-xs">
                <span>Estado</span>
                <strong className="rounded-full bg-amber-100 px-3 py-1 text-amber-800">
                  Pendiente de revisión
                </strong>
              </div>
            </section>
            <section className="mt-5">
              <div className="flex justify-between">
                <h4 className="font-bold">Productos</h4>
                <span className="text-xs text-gray-500">
                  {confirmedOrder.cantidad_unidades} unidades
                </span>
              </div>
              <div className="mt-2 max-h-52 divide-y overflow-y-auto rounded-xl border border-gray-100 bg-white px-4">
                {confirmedOrder.items.map((item) => (
                  <article
                    className="flex justify-between gap-3 py-3 text-sm"
                    key={item.id}
                  >
                    <div>
                      <strong>{item.producto_nombre}</strong>
                      <small className="block text-gray-500">
                        {" "}
                        Talle {item.talle ?? "histórico"} · {item.cantidad} ×{" "}
                        {formatCurrency(Number(item.precio_unitario))}
                      </small>
                    </div>
                    <strong>{formatCurrency(Number(item.subtotal))}</strong>
                  </article>
                ))}
              </div>
            </section>
            <section className="mt-5 rounded-2xl bg-[#171717] p-5 text-white">
              <div className="flex justify-between text-sm text-white/70">
                <span>Total sin descuento</span>
                <span>
                  {formatCurrency(
                    Number(confirmedOrder.subtotal_sin_descuento),
                  )}
                </span>
              </div>
              <div className="mt-2 flex justify-between text-sm text-emerald-300">
                <span>Descuento aplicado</span>
                <strong>
                  − {formatCurrency(Number(confirmedOrder.descuento_aplicado))}
                </strong>
              </div>
              <div className="mt-4 flex justify-between border-t border-white/20 pt-4">
                <span className="font-bold">Total final</span>
                <strong className="text-2xl">
                  {formatCurrency(Number(confirmedOrder.total))}
                </strong>
              </div>
              {Number(confirmedOrder.descuento_aplicado) > 0 && (
                <p className="mt-3 rounded-lg bg-white/10 p-2 text-center text-xs text-emerald-200">
                  Ahorraste{" "}
                  {formatCurrency(Number(confirmedOrder.descuento_aplicado))} en
                  este pedido.
                </p>
              )}
            </section>
            <section className="mt-5 rounded-xl border border-gray-100 p-4 text-sm">
              <strong>Entrega</strong>
              <p className="mt-1 text-gray-600">
                {confirmedOrder.direccion}, {confirmedOrder.localidad},{" "}
                {confirmedOrder.provincia}
              </p>
              <p className="mt-2 text-xs text-gray-500">
                Contacto: {confirmedOrder.cliente_telefono}
                {confirmedOrder.cliente_email
                  ? ` · ${confirmedOrder.cliente_email}`
                  : ""}
              </p>
            </section>
            <div className="mt-5 grid gap-2">
              <a
                  className="rounded-xl bg-emerald-600 p-3 text-center font-bold text-white no-underline"
                  target="_blank"
                  rel="noreferrer"
                  href={whatsappUrl(`Hola, realicé el pedido ${confirmedOrder.codigo} por ${formatCurrency(Number(confirmedOrder.total))}.`)}
                >
                  Consultar por WhatsApp
                </a>
              <Link
                className="rounded-xl border border-[#111111] p-3 text-center font-bold text-[#111111] no-underline"
                to="/mi-cuenta"
                onClick={cart.closeCart}
              >
                Ver en Mi cuenta
              </Link>
              <button
                className="rounded-xl bg-gray-100 p-3 font-bold text-gray-700"
                type="button"
                onClick={cart.closeCart}
              >
                Seguir comprando
              </button>
            </div>
          </div>
        ) : cart.loading || (cart.saving && !cart.items.length) ? (
          <p role="status" className="p-5">Cargando carrito…</p>
        ) : cart.items.length === 0 ? (
          <div className="cart-empty">
            <span className="grid size-14 place-items-center rounded-full border border-neutral-300">
              <svg
                className="size-7 fill-none stroke-current"
                viewBox="0 0 24 24"
                strokeWidth="1.4"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M5.5 8.5h13l-1 11h-11l-1-11Z"
                />
                <path strokeLinecap="round" d="M9 9V6.5a3 3 0 0 1 6 0V9" />
              </svg>
            </span>
            <h3>Tu carrito está vacío</h3>
            <p>Elegí productos del catálogo para comenzar.</p>
            <button type="button" onClick={cart.closeCart}>
              Ver catálogo
            </button>
          </div>
        ) : !review ? (
          <>
            {previous && (
              <section role="alert" className="mx-5 mt-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
                <strong>Tu pedido cambió. Todavía no lo confirmamos.</strong>
                <p>Antes · {previous.cantidad_unidades} unidades · {formatCurrency(Number(previous.total))}</p>
                {ready && result && (
                  <>
                    <p className="font-bold">Ahora · {result.cantidad_unidades} unidades · {formatCurrency(Number(result.total))}</p>

                    {previous.items.map((old) => {
                      const line = result.items.find((item) => item.producto_id === old.producto_id && item.talle === old.talle);
                      if (!line || Number(line.precio_unitario) === Number(old.precio_unitario)) return null;
                      return <p key={old.producto_id + "-" + old.talle}>{old.nombre} · Talle {old.talle} · {formatCurrency(Number(old.precio_unitario))} → {formatCurrency(Number(line.precio_unitario))} c/u</p>;
                    })}
                  </>
                )}
                <button className="mt-2 min-h-10 font-bold underline" type="button" onClick={cart.closeCart}>Seguir comprando</button>
              </section>
            )}
            {insufficient && <StockWarnings issues={issues} />}
            {calculation.isError && !insufficient && (
              <section role="alert" className="cart-error">
                <p>{calculation.error.message}</p>
                <button type="button" onClick={() => void calculation.refetch()}>Volver a calcular</button>
              </section>
            )}
            {result && (
              <div className="cart-progress" role="status">
                {result.aplica_precio_24_productos ? (
                  <strong>¡Precio especial por 24 unidades aplicado!</strong>
                ) : (
                  <>
                    {lostDiscount && <strong className="mb-1 text-amber-900">Perdiste el precio especial por 24 unidades.</strong>}
                    <span>
                      Sumá {result.faltantes_para_precio_24} {result.faltantes_para_precio_24 === 1 ? "unidad" : "unidades"} más
                      {lostDiscount ? " para recuperarlo." : " para acceder al precio especial."}
                    </span>
                  </>
                )}
              </div>
            )}
            <div className="cart-lines">
              {cart.items.map((item, itemIndex) => {
                const calculated = result?.items.find(
                  (line) =>
                    line.producto_id === item.product.id &&
                    line.talle === item.talle,
                );
                const isFirstSizeForProduct =
                  cart.items.findIndex(
                    (cartItem) => cartItem.product.id === item.product.id,
                  ) === itemIndex;
                const additionalSizes = isFirstSizeForProduct
                  ? item.product.talles.filter(
                      (size) =>
                        size.disponible > 0 &&
                        !cart.items.some(
                          (cartItem) =>
                            cartItem.product.id === item.product.id &&
                            cartItem.talle === size.talle,
                        ),
                    )
                  : [];
                return (
                  <article
                    className="cart-line"
                    key={`${item.product.id}-${item.talle}`}
                  >
                    <div className="cart-line-image">
                      {item.product.imagen_url ? (
                        <img
                          src={productImageAsset(
                            item.product.imagen_url,
                            `/api/productos/${item.product.id}/imagen`,
                            180,
                          )}
                          alt=""
                        />
                      ) : (
                        <span>👙</span>
                      )}
                    </div>
                    <div className="cart-line-info">
                      <strong>{item.product.nombre}</strong>
                      <small>
                        Talle {item.talle} ·{" "}
                        {calculated
                          ? `${formatCurrency(Number(calculated.precio_unitario))} c/u`
                          : blocked ? "Precio pendiente" : "Calculando precio…"}
                      </small>
                      <QuantityControl
                        compact
                        value={item.quantity}
                        max={
                          item.product.talles.find(
                            (size) => size.talle === item.talle,
                          )?.disponible ?? 0
                        }
                        onChange={(quantity) =>
                          cart.updateQuantity(
                            item.product.id,
                            item.talle,
                            quantity,
                          )
                        }
                      />
                    </div>
                    <div className="cart-line-end">
                      <button
                        type="button"
                        onClick={() =>
                          cart.removeItem(item.product.id, item.talle)
                        }
                        aria-label={`Eliminar ${item.product.nombre}, talle ${item.talle}`}
                      >
                        ×
                      </button>
                      <strong>
                        {calculated
                          ? formatCurrency(Number(calculated.subtotal))
                          : "—"}
                      </strong>
                    </div>
                    {additionalSizes.length > 0 && (
                      <div className="col-span-3 rounded-xl border border-neutral-200 bg-neutral-100/70 p-3">
                        <div className="flex items-center gap-2">
                          <span
                            className="grid size-7 shrink-0 place-items-center rounded-full bg-black text-sm font-bold text-white"
                            aria-hidden="true"
                          >
                            +
                          </span>
                          <div>
                            <strong className="block text-[11px] leading-tight">
                              Sumar otro talle
                            </strong>
                            <small className="text-[10px] text-neutral-500">
                              Elegí uno y agregamos 1 unidad.
                            </small>
                          </div>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {additionalSizes.map((size) => (
                            <button
                              key={size.talle}
                              type="button"
                              className="min-w-16 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-center shadow-sm transition hover:-translate-y-0.5 hover:border-black hover:shadow-md"
                              onClick={() =>
                                cart.addItem(item.product, 1, size.talle)
                              }
                              aria-label={`Agregar ${item.product.nombre}, talle ${size.talle}`}
                            >
                              <span className="block text-[8px] font-bold uppercase tracking-wider text-neutral-400">
                                Talle
                              </span>
                              <strong className="mt-0.5 block text-sm leading-none">
                                {size.talle}
                              </strong>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
            <div className="cart-summary">
              <div>
                <span>Productos diferentes</span>
                <strong>
                  {result?.cantidad_productos_diferentes ?? cart.items.length}
                </strong>
              </div>
              <div>
                <span>Unidades totales</span>
                <strong>{result?.cantidad_unidades ?? cart.totalUnits}</strong>
              </div>
              <div
                className={`original-total ${hasDiscount ? "discounted" : ""}`}
              >
                <span>Total sin descuento</span>
                <strong>
                  {result
                    ? formatCurrency(Number(result.subtotal_sin_descuento))
                    : pendingTotal}
                </strong>
              </div>
              <div className={`discount-row ${hasDiscount ? "active" : ""}`}>
                <span>Descuento aplicado</span>
                <strong>
                  {result
                    ? `− ${formatCurrency(Number(result.descuento_aplicado))}`
                    : pendingTotal}
                </strong>
              </div>
              <div className="cart-total">
                <span>Total a pagar</span>
                <strong>
                  {result
                    ? formatCurrency(Number(result.total))
                    : pendingTotal}
                </strong>
              </div>
              <button
                className="checkout-button"
                type="button"
                disabled={!ready || orderMutation.isPending}
                onClick={() => {
                  if (!result || !ready) return;
                  orderMutation.reset();
                  setReview({ ...result, version: cart.version });
                  drawer.current?.scrollTo(0, 0);
                }}
              >
                {previous ? "Revisar pedido actualizado" : "Revisar compra"}
              </button>
              <button
                className="clear-cart"
                type="button"
                onClick={cart.clearCart}
              >
                Vaciar carrito
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="review-notice">
              <strong>Revisá todos los detalles</strong>
              <span>
                Estos serán los valores que se enviarán al confirmar el pedido.
              </span>
            </div>
            <div className="cart-lines review-lines">
              {result?.items.map((item) => (
                <article
                  className="review-line"
                  key={`${item.producto_id}-${item.talle}`}
                >
                  <div>
                    <strong>{item.nombre}</strong>
                    <small>
                      Talle {item.talle} · {item.cantidad}{" "}
                      {item.cantidad === 1 ? "unidad" : "unidades"}
                    </small>
                  </div>
                  <div className="review-prices">
                    {Number(item.descuento_aplicado) > 0 && (
                      <small>
                        {formatCurrency(Number(item.precio_mayorista))} c/u
                      </small>
                    )}
                    <span>
                      {formatCurrency(Number(item.precio_unitario))} c/u
                    </span>
                    <strong>{formatCurrency(Number(item.subtotal))}</strong>
                  </div>
                </article>
              ))}
            </div>
            <div className="cart-summary review-summary">
              <div>
                <span>Productos diferentes</span>
                <strong>{result?.cantidad_productos_diferentes}</strong>
              </div>
              <div>
                <span>Unidades totales</span>
                <strong>{result?.cantidad_unidades}</strong>
              </div>
              <div
                className={`original-total ${hasDiscount ? "discounted" : ""}`}
              >
                <span>Total sin descuento</span>
                <strong>
                  {result
                    ? formatCurrency(Number(result.subtotal_sin_descuento))
                    : "—"}
                </strong>
              </div>
              <div className={`discount-row ${hasDiscount ? "active" : ""}`}>
                <span>Descuento aplicado</span>
                <strong>
                  {result
                    ? `− ${formatCurrency(Number(result.descuento_aplicado))}`
                    : "—"}
                </strong>
              </div>
              <div className="cart-total">
                <span>Total final a pagar</span>
                <strong>
                  {result ? formatCurrency(Number(result.total)) : "—"}
                </strong>
              </div>
              <section className="mt-5 border border-neutral-200 bg-neutral-50 p-4 text-sm">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <strong>Datos de tu cuenta</strong>
                    <p className="mt-1 text-neutral-600">
                      Usaremos esta información para registrar y coordinar el
                      pedido.
                    </p>
                  </div>
                  <Link
                    className="text-xs font-bold text-black"
                    to="/mi-cuenta?seccion=profile"
                    onClick={cart.closeCart}
                  >
                    Editar
                  </Link>
                </div>
                {profileComplete ? (
                  <div className="mt-4 space-y-1 border-t border-neutral-200 pt-4">
                    <p>
                      <strong>{user?.nombre}</strong>
                    </p>
                    <p>
                      {user?.domicilio}, {user?.localidad_partido},{" "}
                      {user?.provincia}
                    </p>
                    <p>
                      {user?.telefono} · {user?.email}
                    </p>
                  </div>
                ) : (
                  <div className="mt-4 border border-amber-200 bg-amber-50 p-3 text-amber-900">
                    <strong>Faltan datos en tu cuenta</strong>
                    <p className="mt-1 text-xs">
                      Completá teléfono, provincia y localidad una
                      sola vez para confirmar pedidos.
                    </p>
                    <Link
                      className="mt-3 inline-block bg-black px-4 py-2 text-xs font-bold text-white no-underline"
                      to="/mi-cuenta?seccion=profile"
                      onClick={cart.closeCart}
                    >
                      Completar mis datos
                    </Link>
                  </div>
                )}
              </section>
              {orderMutation.isError ? (
                <p className="cart-error">{orderMutation.error.message}</p>
              ) : null}
              <button
                className="checkout-button"
                type="button"
                disabled={!profileComplete || !ready || orderMutation.isPending}
                onClick={confirmOrder}
              >
                {orderMutation.isPending
                  ? "Enviando pedido…"
                  : "Confirmar pedido"}
              </button>
              <button
                className="back-to-cart"
                type="button"
                disabled={orderMutation.isPending}
                onClick={() => setReview(null)}
              >
                ← Modificar carrito
              </button>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
