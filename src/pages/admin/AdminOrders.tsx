import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router-dom";
import {
  getAdminOrder,
  getAdminOrders,
  sendOrderToDux,
  updateOrderStatus,
  updateOrderStatuses,
} from "../../api/orders";
import type { OrderStatus } from "../../types/order";
import { formatCurrency } from "../../utils/currency";
import { getDuxConfiguration } from "../../api/admin";
import { ClientPurchaseModal, type ClientPurchaseModalClient } from "../../components/admin/ClientPurchaseModal";
import { Pagination } from "../../components/Pagination";

const states: OrderStatus[] = [
  "pendiente",
  "contactado",
  "confirmado",
  "cancelado",
];

const stateLabels: Record<string, string> = {
  pendiente: "En espera",
  contactado: "Procesado",
  confirmado: "Completado",
  cancelado: "Cancelado",
  completed: "Completado",
  processing: "Procesando",
  "on-hold": "En espera",
  cancelled: "Cancelado",
  refunded: "Reembolsado",
  failed: "Fallido",
};

const stateStyles: Record<string, string> = {
  pendiente: "border-amber-200 bg-amber-50 text-amber-800",
  contactado: "border-blue-200 bg-blue-50 text-blue-800",
  confirmado: "border-emerald-200 bg-emerald-50 text-emerald-800",
  cancelado: "border-red-200 bg-red-50 text-red-800",
};

function nombreCompletoCliente(order: { cliente_nombre: string; cliente_apellido?: string | null }) {
  const nombre = order.cliente_nombre.trim()
  const apellido = order.cliente_apellido?.trim()
  return apellido && !nombre.toLocaleLowerCase('es').endsWith(apellido.toLocaleLowerCase('es'))
    ? `${nombre} ${apellido}`
    : nombre
}

const ARGENTINA_TIME_ZONE = "America/Argentina/Buenos_Aires";

function formatOrderDate(value: string) {
  const date = new Date(value);
  const elapsedHours = Math.floor((Date.now() - date.getTime()) / 3_600_000);

  if (elapsedHours >= 0 && elapsedHours < 24) {
    return elapsedHours === 0 ? "Hace menos de 1 hora" : `Hace ${elapsedHours} ${elapsedHours === 1 ? "hora" : "horas"}`;
  }

  return new Intl.DateTimeFormat("es-AR", {
    timeZone: ARGENTINA_TIME_ZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date).replace(/\./g, "");
}

function formatOrderTime(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: ARGENTINA_TIME_ZONE,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(value));
}

export function AdminOrders() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedId = Number(searchParams.get("pedido_id")) || null;
  const [status, setStatus] = useState<OrderStatus | "">("pendiente");
  const [approval, setApproval] = useState("");
  const [source, setSource] = useState("todos");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [month, setMonth] = useState("");
  const [page, setPage] = useState(1);
  const [order, setOrder] = useState<'fecha_desc'|'total_desc'|'total_asc'|'unidades_desc'|'unidades_asc'>('fecha_desc');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [selectedClient, setSelectedClient] = useState<ClientPurchaseModalClient | null>(null);
  const [personal, setPersonal] = useState(1051689);
  const [selectedOrderKeys, setSelectedOrderKeys] = useState<Set<string>>(new Set());
  const [bulkStatus, setBulkStatus] = useState<OrderStatus>("confirmado");
  const queryClient = useQueryClient();
  const orders = useQuery({
    queryKey: ["admin-orders", source, approval, status, search, dateFrom, dateTo, order, page],
    queryFn: () => getAdminOrders(status, page, search, dateFrom, dateTo, source, order, approval),
  });
  const requestedOrder = useQuery({
    queryKey: ["admin-order", requestedId],
    queryFn: () => getAdminOrder(requestedId!),
    enabled: requestedId !== null,
  });
  const duxConfiguration = useQuery({ queryKey: ["dux-configuration"], queryFn: getDuxConfiguration });
  const duxWritingEnabled = duxConfiguration.data?.escritura_habilitada === true;
  const refreshOrders = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ["admin-orders"] }),
    queryClient.invalidateQueries({ queryKey: ["admin-order"] }),
  ]);
  const update = useMutation({
    mutationFn: ({ id, next, origin, previous }: { id: number; previous: string; next: OrderStatus; origin: 'tienda'|'wordpress' }) =>
      updateOrderStatus(id, next, origin, previous),
    onSettled: refreshOrders,
  });
  const visibleOrders = orders.data?.items ?? [];
  const orderKey = (item: { id: number; origen: string }) => `${item.origen}-${item.id}`;
  const selectedOrders = visibleOrders.filter((item) => selectedOrderKeys.has(orderKey(item)));
  const allVisibleSelected = visibleOrders.length > 0 && selectedOrders.length === visibleOrders.length;
  const bulkUpdate = useMutation({
    mutationFn: () => updateOrderStatuses(selectedOrders.map((item) => ({ id: item.id, origen: item.origen, estado_anterior: item.estado })), bulkStatus),
    onSettled: () => {
      setSelectedOrderKeys(new Set());
      return refreshOrders();
    },
  });
  useEffect(() => {
    setSelectedOrderKeys(new Set());
  }, [source, approval, status, search, dateFrom, dateTo, order, page]);
  const selected = requestedOrder.data ?? orders.data?.items.find((order) => order.id === selectedId);
  const sendDux = useMutation({
    mutationFn: ({ id, idPersonal }: { id: number; idPersonal: number }) =>
      sendOrderToDux(id, idPersonal),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["admin-orders"] }),
  });

  return (
    <div className="admin-page">
      <header className="admin-page-header">
        <div>
          <p className="eyebrow">GESTIÓN COMERCIAL</p>
          <h1>Pedidos</h1>
          <span>Pedidos históricos de WordPress y compras nuevas de la tienda.</span>
        </div>
      </header>
      <section className="admin-panel-card overflow-hidden p-0">
        <div className="border-b border-gray-100 p-4">
          <p className="text-[10px] font-bold uppercase tracking-[.16em] text-neutral-500">
            Filtrar por estado
          </p>
        </div>
        <div className="flex flex-wrap gap-2 p-4">
          {([
            ["pendiente", "En espera"],
            ["contactado", "Procesado"],
            ["confirmado", "Completado"],
            ["cancelado", "Cancelado"],
            ["", "Todos"],
          ] as const).map(([value, label]) => (
            <button
              key={value || "todos"}
              type="button"
              className={`rounded-full border px-4 py-2 text-xs font-bold transition ${status === value ? (value ? stateStyles[value] : "border-[#111111] bg-[#111111] text-white") : (value ? `${stateStyles[value]} opacity-75 hover:opacity-100` : "border-gray-100 bg-gray-100 text-gray-600 hover:bg-gray-200")}`}
              onClick={() => { setStatus(value); setPage(1); }}
            >
              {value ? `${label} (${orders.data?.conteos_estado[value] ?? 0})` : label}
            </button>
          ))}
        </div>
      </section>
      <section className="grid gap-4 border border-neutral-200 bg-white p-5 md:grid-cols-2 xl:grid-cols-5">
        <label className="text-xs font-bold xl:col-span-2">Pedido o cliente<input className="admin-filter mt-2 w-full" value={search} onChange={(event)=>{setSearch(event.target.value);setPage(1)}} placeholder="Código, ID, nombre, email o teléfono"/></label>
        <label className="text-xs font-bold">Mes completo<input className="admin-filter mt-2 w-full" type="month" value={month} onChange={(event)=>{const value=event.target.value;setMonth(value);if(value){const [year,monthNumber]=value.split('-').map(Number);const lastDay=new Date(year,monthNumber,0).getDate();setDateFrom(`${value}-01`);setDateTo(`${value}-${String(lastDay).padStart(2,'0')}`)}else{setDateFrom('');setDateTo('')}setPage(1)}}/></label>
        <label className="text-xs font-bold">Desde<input className="admin-filter mt-2 w-full" type="date" value={dateFrom} onChange={(event)=>{setDateFrom(event.target.value);setMonth('');setPage(1)}}/></label>
        <label className="text-xs font-bold">Hasta<input className="admin-filter mt-2 w-full" type="date" min={dateFrom||undefined} value={dateTo} onChange={(event)=>{setDateTo(event.target.value);setMonth('');setPage(1)}}/></label>
        <div className="flex flex-wrap items-end gap-3 md:col-span-2 xl:col-span-5">
          <label className="grow text-xs font-bold sm:max-w-56">Origen
            <select className="admin-filter mt-2 w-full" value={source} onChange={(event) => {
              setSource(event.target.value);
              if (event.target.value === "wordpress") setApproval("");
              setPage(1);
            }}>
              <option value="todos">Todos</option>
              <option value="tienda">Nueva tienda</option>
              <option value="wordpress">Importados de WordPress</option>
            </select>
          </label>
          <label className="grow text-xs font-bold sm:max-w-56">Tipo de aprobación
            <select className="admin-filter mt-2 w-full" value={approval} onChange={(event) => {
              setApproval(event.target.value);
              if (event.target.value && source === "wordpress") setSource("tienda");
              setPage(1);
            }}>
              <option value="">Todas</option>
              <option value="automatica">Automática</option>
              <option value="manual">Manual</option>
            </select>
          </label>
          <button className="h-10 border border-neutral-300 px-4 text-xs font-bold disabled:opacity-40"
            type="button" disabled={!search && status === "pendiente" && !dateFrom && !dateTo && source === "todos" && !approval && order === "fecha_desc"}
            onClick={() => {
              setSearch(""); setStatus("pendiente"); setSource("todos"); setApproval("");
              setDateFrom(""); setDateTo(""); setMonth(""); setOrder("fecha_desc"); setPage(1);
            }}>
            Limpiar filtros
          </button>
        </div>
      </section>
      <section className="admin-panel-card admin-table-card">
        <div className="admin-card-header">
          <div>
            <h2>{orders.data?.total ?? 0} pedidos encontrados</h2>
            <p>{dateFrom||dateTo?`Período: ${dateFrom||'inicio'} al ${dateTo||'hoy'}`:'Ordenados desde el más reciente.'}</p>
            {orders.data && <p className="mt-1 text-sm font-semibold text-amber-800">Valor total del filtro: {formatCurrency(Number(orders.data.importe_total))}</p>}
          </div>
        </div>
        {selectedOrders.length > 0 && <div className="flex flex-wrap items-center gap-3 border-b border-amber-200 bg-amber-50 px-5 py-3 text-sm text-amber-950">
          <strong>{selectedOrders.length} pedido{selectedOrders.length === 1 ? "" : "s"} seleccionado{selectedOrders.length === 1 ? "" : "s"}</strong>
          <label className="ml-auto flex items-center gap-2 text-xs font-bold">Cambiar a<select className="rounded border border-amber-300 bg-white px-2 py-1.5" value={bulkStatus} onChange={(event) => setBulkStatus(event.target.value as OrderStatus)}>{states.map((item) => <option key={item} value={item}>{stateLabels[item]}</option>)}</select></label>
          <button type="button" className="rounded bg-neutral-950 px-3 py-2 text-xs font-bold text-white disabled:opacity-40" disabled={bulkUpdate.isPending} onClick={() => { if (window.confirm(`¿Cambiar ${selectedOrders.length} pedido${selectedOrders.length === 1 ? "" : "s"} a “${stateLabels[bulkStatus]}”?`)) bulkUpdate.mutate() }}>{bulkUpdate.isPending ? "Actualizando…" : "Aplicar a seleccionados"}</button>
          <button type="button" className="text-xs font-bold underline" onClick={() => setSelectedOrderKeys(new Set())}>Quitar selección</button>
        </div>}
        {update.isError && !selected && <p role="alert" className="border-b border-red-200 bg-red-50 px-5 py-3 text-sm text-red-700">{update.error.message}</p>}
        {bulkUpdate.isError && <p className="border-b border-red-200 bg-red-50 px-5 py-3 text-sm text-red-700">{bulkUpdate.error.message}</p>}
        {orders.isError ? (
          <div className="admin-status" role="alert">No se pudieron cargar los pedidos.</div>
        ) : orders.isLoading ? (
          <div className="admin-status">
            <span className="loader" />
          </div>
        ) : orders.data?.items.length === 0 ? (
          <div className="admin-status">
            <strong>No hay pedidos con estos filtros</strong>
            <p>Probá con otro estado o cambiá los filtros.</p>
          </div>
        ) : (
          <div className="admin-table-wrap">
            <table>
              <thead>
                <tr>
                  <th><input aria-label="Seleccionar pedidos visibles" type="checkbox" checked={allVisibleSelected} onChange={(event) => setSelectedOrderKeys(event.target.checked ? new Set(visibleOrders.map(orderKey)) : new Set())} /></th>
                  <th>Pedido</th>
                  <th>Cliente</th>
                  <th>Fecha</th>
                  <th>Hora</th>
                  <th><button type="button" className="font-bold hover:underline" onClick={() => { setOrder(current => current === 'unidades_desc' ? 'unidades_asc' : current === 'unidades_asc' ? 'fecha_desc' : 'unidades_desc'); setPage(1); }}>Unidades {order === 'unidades_desc' ? '↓' : order === 'unidades_asc' ? '↑' : '↕'}</button></th>
                  <th><button type="button" className="font-bold hover:underline" onClick={() => { setOrder(current => current === 'total_desc' ? 'total_asc' : 'total_desc'); setPage(1); }}>Total {order === 'total_desc' ? '↓' : order === 'total_asc' ? '↑' : '↕'}</button></th>
                  <th>Estado</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {orders.data?.items.map((order) => (
                  <tr key={`${order.origen}-${order.id}`}>
                    <td><input aria-label={`Seleccionar ${order.codigo}`} type="checkbox" checked={selectedOrderKeys.has(orderKey(order))} onChange={(event) => setSelectedOrderKeys((current) => { const next = new Set(current); if (event.target.checked) next.add(orderKey(order)); else next.delete(orderKey(order)); return next; })} /></td>
                    <td>
                      <strong>{order.codigo}</strong>
                      <small>{order.origen === 'wordpress' ? 'WordPress · histórico' : 'Nueva tienda'}</small>
                    </td>
                    <td>
                      {order.usuario_id ? (
                        <button
                          type="button"
                          className="text-left font-bold hover:underline"
                          onClick={() => setSelectedClient({
                            id: order.usuario_id!,
                            nombre: order.cliente_primer_nombre || order.cliente_nombre,
                            apellido: order.cliente_apellido,
                            email: order.cliente_email,
                          })}
                        >
                          {nombreCompletoCliente(order)}
                        </button>
                      ) : (
                        <strong title="Este pedido no está vinculado a una cuenta web">{nombreCompletoCliente(order)}</strong>
                      )}
                      <small>{order.cliente_telefono}</small>
                    </td>
                    <td>{formatOrderDate(order.creado_en)}</td>
                    <td>{formatOrderTime(order.creado_en)}</td>
                    <td>{order.cantidad_unidades}</td>
                    <td>
                      <strong>{formatCurrency(Number(order.total))}</strong>
                    </td>
                    <td>
                      <select
                        className={`rounded-full border px-3 py-1.5 text-xs font-bold outline-none ${stateStyles[order.estado] || "border-neutral-200 bg-neutral-50 text-neutral-700"}`}
                        value={order.estado}
                        disabled={update.isPending}
                        onChange={(event) =>
                          update.mutate({
                            id: order.id,
                            next: event.target.value as OrderStatus,
                            origin: order.origen,
                            previous: order.estado,
                          })
                        }
                      >
                        {states.map((state) => (
                          <option key={state} value={state}>{stateLabels[state]}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <button
                        className="order-detail-button"
                        onClick={() => { update.reset(); setSearchParams({}); setSelectedId(order.id) }}
                      >
                        Ver detalle
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {orders.data && <Pagination page={page} totalPages={orders.data.total_paginas} onPageChange={setPage} />}
      </section>
      {selectedClient ? <ClientPurchaseModal client={selectedClient} onClose={() => setSelectedClient(null)} /> : null}
      {selected && <>
        {createPortal(<section className="order-print-invoice" aria-hidden="true">
          <header className="order-print-invoice-header">
            <h1>Comprobante de pedido</h1>
            <strong>Pupas Mayorista</strong>
          </header>
          <div className="order-print-invoice-info">
            <section>
              <strong>{nombreCompletoCliente(selected)}</strong>
              <span>{selected.direccion}</span>
              <span>{selected.localidad}</span>
              <span>{selected.provincia}</span>
              <span>{selected.cliente_telefono}</span>
            </section>
            <section>
              <span><b>Número de pedido:</b> {selected.codigo}</span>
              <span><b>Fecha de pedido:</b> {new Date(selected.creado_en).toLocaleDateString('es-AR', { dateStyle: 'long' })}</span>
              <span><b>Método de pago:</b> A convenir</span>
              <span><b>Estado:</b> {stateLabels[selected.estado] || selected.estado}</span>
            </section>
          </div>
          <table className="order-print-invoice-table">
            <thead><tr><th>Producto</th><th>Cantidad</th><th>Precio</th></tr></thead>
            <tbody>{selected.items.map(item => <tr key={item.id}><td>{item.producto_nombre}{item.talle ? ` · Talle ${item.talle}` : ''}</td><td>{item.cantidad}</td><td>{formatCurrency(Number(item.precio_unitario))}</td></tr>)}</tbody>
          </table>
          <section className="order-print-invoice-totals">
            <div><span>Subtotal</span><strong>{formatCurrency(Number(selected.subtotal_sin_descuento))}</strong></div>
            {Number(selected.descuento_aplicado) > 0 && <div><span>Descuento</span><strong>− {formatCurrency(Number(selected.descuento_aplicado))}</strong></div>}
            <div className="order-print-invoice-total"><span>Total</span><strong>{formatCurrency(Number(selected.total))}</strong></div>
          </section>
        </section>, document.body)}
        <div className="order-modal !bg-black/75 backdrop-blur-sm" onMouseDown={() => { setSelectedId(null); setSearchParams({}) }}>
          <aside className="printable-order !max-h-[94vh] !max-w-5xl !overflow-y-auto !rounded-3xl !bg-[#f4f4f2] shadow-[0_30px_100px_rgba(0,0,0,.45)] [scrollbar-gutter:stable]" onMouseDown={(event) => event.stopPropagation()}>
            <header className="sticky top-0 z-20 !items-start !border-b-0 !bg-neutral-950 !px-6 !py-5 !text-white sm:!px-8 sm:!py-6">
              <div>
                <p className="text-[9px] font-bold uppercase tracking-[.24em] text-white/50">GESTIÓN DE PEDIDO</p>
                <div className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1"><h2 className="font-serif text-3xl sm:text-4xl">{selected.codigo}</h2><span className="text-xs text-white/55">{new Date(selected.creado_en).toLocaleString("es-AR", { dateStyle: "long", timeStyle: "short" })}</span></div>
              </div>
              <div className="no-print flex items-center gap-2"><button type="button" className="rounded-full border border-white/20 px-4 py-2 text-xs font-bold text-white transition hover:bg-white hover:text-black" onClick={() => window.print()}>Imprimir</button><button className="grid size-10 place-items-center rounded-full border border-white/20 text-2xl text-white transition hover:bg-white hover:text-black" aria-label="Cerrar detalle" onClick={() => { setSelectedId(null); setSearchParams({}) }}>×</button></div>
            </header>

            <div className="grid gap-4 p-5 sm:p-6 md:grid-cols-[1fr_1fr_auto]">
              <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
                <p className="eyebrow">CLIENTE</p>
                <strong className="mt-2 block text-lg">{nombreCompletoCliente(selected)}</strong>
                <a className="mt-3 flex items-center gap-2 text-sm text-neutral-700 no-underline hover:text-black" href={`tel:${selected.cliente_telefono}`}><span className="grid size-7 place-items-center rounded-full bg-neutral-100 text-xs">☎</span>{selected.cliente_telefono}</a>
                {selected.cliente_email ? <a className="mt-2 flex items-center gap-2 break-all text-sm text-neutral-500 no-underline hover:text-black" href={`mailto:${selected.cliente_email}`}><span className="grid size-7 shrink-0 place-items-center rounded-full bg-neutral-100 text-xs">@</span>{selected.cliente_email}</a> : <span className="mt-2 block text-sm text-neutral-400">Email no informado</span>}
              </section>
              <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
                <p className="eyebrow">ENTREGA</p>
                <strong className="mt-2 block text-sm">{selected.direccion}</strong>
                <span className="mt-1 block text-sm text-neutral-500">{selected.localidad}, {selected.provincia}</span>
                {selected.observaciones && <div className="mt-4 rounded-xl bg-amber-50 p-3"><small className="font-bold uppercase tracking-wider text-amber-800">Nota del cliente</small><p className="mt-1 text-sm leading-5 text-amber-950">{selected.observaciones}</p></div>}
              </section>
              <section className={`min-w-44 rounded-2xl border p-5 shadow-sm ${stateStyles[selected.estado] || 'border-neutral-200 bg-white text-neutral-800'}`}>
                <p className="text-[9px] font-bold uppercase tracking-[.18em]">ESTADO</p>
                <strong className="mt-2 block text-lg">{stateLabels[selected.estado] || selected.estado}</strong>
                {update.isError && update.variables.id === selected.id && update.variables.origin === selected.origen && (
                  <p role="alert" className="mt-2 text-sm text-red-800">{update.error.message}</p>
                )}
                <div className="no-print"><span className="mt-2 block text-xs opacity-70">Actualizá el avance del pedido.</span><select className="mt-4 w-full rounded-lg border border-current/20 bg-white/80 px-3 py-2.5 text-xs font-bold outline-none" value={selected.estado} disabled={update.isPending} onChange={(event) => update.mutate({ id: selected.id, previous: selected.estado, next: event.target.value as OrderStatus, origin: selected.origen })}>{states.map(state => <option key={state} value={state}>{stateLabels[state]}</option>)}</select></div>
              </section>
            </div>

            <section className="mx-5 overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm sm:mx-6">
              <div className="flex items-end justify-between border-b border-neutral-200 bg-white p-5"><div><p className="eyebrow">02 · PRODUCTOS</p><h3 className="mt-1 font-serif text-2xl">Contenido del pedido</h3></div><div className="rounded-xl bg-neutral-100 px-4 py-2 text-right text-xs text-neutral-500"><strong className="block text-neutral-900">{selected.cantidad_unidades} unidades</strong>{selected.cantidad_productos_diferentes} productos diferentes</div></div>
              <div className="divide-y divide-neutral-200">
              {selected.items.map((item) => (
                <article className="grid gap-3 p-5 transition hover:bg-neutral-50 sm:grid-cols-[1fr_auto_auto] sm:items-center" key={item.id}>
                  <div className="min-w-0">
                    <strong>{item.producto_nombre}</strong>
                    <small className="mt-1 block text-neutral-500">Código Dux: {item.dux_codigo || "Sin código"} · Talle {item.talle ?? "histórico"}</small>
                  </div>
                  <div className="text-sm sm:text-right"><small className="block text-[9px] uppercase tracking-wider text-neutral-400">Cantidad × unitario</small><span>{item.cantidad} × {formatCurrency(Number(item.precio_unitario))}</span></div>
                  <div className="sm:min-w-28 sm:text-right"><small className="block text-[9px] uppercase tracking-wider text-neutral-400">Subtotal</small><strong>{formatCurrency(Number(item.subtotal))}</strong></div>
                </article>
              ))}
              </div>
            </section>

            <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-[1fr_340px]">
            {selected.origen === 'wordpress' ? <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm"><p className="eyebrow">ORIGEN</p><strong className="mt-1 block text-lg">Importado de WordPress</strong><p className="mt-3 text-sm text-neutral-600">Ahora se gestiona desde esta página. No modifica stock histórico ni se envía a Dux.</p><small className="mt-3 block text-neutral-400">Estado original: {stateLabels[selected.estado_original || ''] || selected.estado_original} · ID WooCommerce: #{selected.wordpress_id}</small></section> : <section className="no-print rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between gap-3"><div><p className="eyebrow">INTEGRACIÓN</p><strong className="mt-1 block text-lg">Sincronización con Dux</strong></div><span className={`border px-3 py-1 text-[10px] font-bold uppercase ${selected.estado_sync_dux === 'enviado' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : selected.estado_sync_dux === 'error' ? 'border-red-200 bg-red-50 text-red-700' : 'border-neutral-300 bg-white text-neutral-600'}`}>{selected.estado_sync_dux}</span></div>
              {selected.estado_sync_dux === 'enviado' ? (
                <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm"><strong className="text-emerald-800">✓ Pedido enviado correctamente</strong><p className="mt-1 text-neutral-600">Número en Dux: #{selected.dux_nro_pedido || selected.dux_id_pedido}</p>{selected.sincronizado_dux_en && <p className="mt-1 text-xs text-neutral-400">Sincronizado el {new Date(selected.sincronizado_dux_en).toLocaleString('es-AR')}</p>}</div>
              ) : <>
                <label className="mt-4 block text-xs font-bold">Vendedor asignado<select className="admin-filter mt-2 w-full" value={personal} onChange={(event) => setPersonal(Number(event.target.value))}>
                    <option value={1051689}>Romina Tiecher</option>
                    <option value={796900}>Julio</option>
                  </select></label>
                  <button className="mt-3 w-full rounded-xl bg-[#111111] px-4 py-3 text-xs font-bold text-white transition hover:bg-neutral-700 disabled:cursor-not-allowed disabled:opacity-50" disabled={sendDux.isPending || !duxWritingEnabled || selected.estado === 'cancelado'} onClick={() => sendDux.mutate({ id: selected.id, idPersonal: personal })}>
                    {selected.estado === 'cancelado' ? 'Pedido cancelado' : !duxWritingEnabled ? 'Bloqueado en desarrollo' : sendDux.isPending ? 'Enviando…' : selected.estado_sync_dux === 'error' ? 'Reintentar' : 'Enviar a Dux'}
                  </button>
                {!duxWritingEnabled && <p className="mt-2 text-xs text-amber-800">La escritura en Dux está deshabilitada por seguridad.</p>}
                {selected.error_sync_dux && <p className="mt-2 text-xs text-red-700">{selected.error_sync_dux}</p>}
                {sendDux.isError && <p className="mt-2 text-xs text-red-700">{sendDux.error.message}</p>}
              </>}
            </section>}
            <section className="rounded-2xl bg-neutral-950 p-5 text-white shadow-sm"><p className="text-[9px] font-bold uppercase tracking-[.18em] text-white/45">RESUMEN ECONÓMICO</p><div className="mt-4 space-y-3 text-sm"><div className="flex justify-between gap-4"><span className="text-white/55">Subtotal</span><strong>{formatCurrency(Number(selected.subtotal_sin_descuento))}</strong></div><div className="flex justify-between gap-4 text-emerald-400"><span>Descuento</span><strong>− {formatCurrency(Number(selected.descuento_aplicado))}</strong></div><div className="flex items-end justify-between gap-4 border-t border-white/20 pt-4"><span className="font-bold">Total final</span><strong className="font-serif text-3xl">{formatCurrency(Number(selected.total))}</strong></div>{selected.aplica_precio_24_productos && <p className="rounded-lg border border-emerald-400/30 bg-emerald-400/10 p-2 text-center text-[10px] font-bold uppercase text-emerald-300">Precio por cantidad aplicado</p>}</div></section>
            </div>

            {selected.estado !== 'cancelado' ? <section className="no-print mx-5 mb-6 flex flex-col gap-4 rounded-2xl border border-red-200 bg-red-50 p-4 sm:mx-6 sm:flex-row sm:items-center sm:justify-between"><div><strong className="text-red-900">Zona de cancelación</strong><p className="mt-1 max-w-2xl text-xs text-red-700">Impide continuar procesándolo.{selected.dux_id_pedido ? ' Como ya existe en Dux, también deberá cancelarse allí.' : ''}</p></div><button className="shrink-0 rounded-xl bg-red-700 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-red-800 disabled:opacity-50" disabled={update.isPending} onClick={() => { if (window.confirm(`¿Confirmás la cancelación del pedido ${selected.codigo}?`)) update.mutate({ id: selected.id, previous: selected.estado, next: 'cancelado', origin: selected.origen }, { onSuccess: () => { setSelectedId(null); setSearchParams({}) } }) }}>{update.isPending ? 'Cancelando…' : 'Cancelar pedido'}</button></section> : <section className="mx-5 mb-6 rounded-2xl border border-gray-200 bg-gray-50 p-4 text-sm font-bold text-gray-600 sm:mx-6">Este pedido está cancelado.</section>}
          </aside>
        </div>
      </>}
    </div>
  );
}
