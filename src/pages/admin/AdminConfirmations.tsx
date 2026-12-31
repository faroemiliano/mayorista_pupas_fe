import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiPatch } from "../../api/client";
import type { AuthUser } from "../../types/auth";
import { Pagination } from "../../components/Pagination";

type StatusFilter = "todos" | "pendiente" | "aprobado" | "rechazado";
type Approval = "manual" | "automatica";
type Filter = StatusFilter | Approval;
const approvalLabels = { manual: "Manual", automatica: "Automática", wordpress: "WordPress" };
const labels = {
  pendiente: "Pendiente",
  aprobado: "Aprobado",
  rechazado: "Rechazado",
};
const channelLabels: Record<string, string> = {
  local_fisico: "Local físico",
  tienda_online: "Tienda online",
  ambos: "Local físico + online",
};
type UsersPage = {
  items: (AuthUser & { tipo_aprobacion: keyof typeof approvalLabels | null })[];
  totales_aprobacion: Record<Approval, number>;
  total: number;
  page: number;
  limit: number;
  total_paginas: number;
  totales_estado: Record<Exclude<StatusFilter, "todos">, number>;
};

export function AdminConfirmations() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<Filter>("pendiente");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [submittedSearch, setSubmittedSearch] = useState("");
  const params = new URLSearchParams({ page: String(page), limit: "25" });
  if (filter === "manual" || filter === "automatica") {
    params.set("tipo_aprobacion", filter);
  } else if (filter !== "todos") {
    params.set("estado", filter);
  }
  if (submittedSearch) params.set("buscar", submittedSearch);
  const users = useQuery({
    queryKey: ["admin-users-page", filter, page, submittedSearch],
    queryFn: () => apiGet<UsersPage>(`/api/admin/usuarios/paginados?${params}`),
  });
  const update = useMutation({
    mutationFn: ({
      id,
      estado,
    }: {
      id: number;
      estado: "aprobado" | "rechazado";
    }) => apiPatch<AuthUser>(`/api/admin/usuarios/${id}/estado`, { estado }),
    onSuccess: async () => {
      if (page > 1 && users.data?.items.length === 1 && filter !== "todos") {
        setPage(page - 1);
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-users-page"] }),
        queryClient.invalidateQueries({ queryKey: ["admin-web-clients"] }),
      ]);
    },
  });
  const visible = users.data?.items ?? [];
  const counts = users.data?.totales_estado ?? {
    pendiente: 0,
    aprobado: 0,
    rechazado: 0,
  };
  const totalClients = counts.pendiente + counts.aprobado + counts.rechazado;

  const filters: [Filter, string, number][] = [
    ["pendiente", "Pendientes", counts.pendiente],
    ["aprobado", "Aprobados", counts.aprobado],
    ["rechazado", "Rechazados", counts.rechazado],
    ["todos", "Todos", totalClients],
    ["manual", "Aprobación manual", users.data?.totales_aprobacion?.manual ?? 0],
    ["automatica", "Aprobación automática", users.data?.totales_aprobacion?.automatica ?? 0],
  ];

  return (
    <div className="admin-page">
      <header className="admin-page-header">
        <div>
          <p className="eyebrow">GESTIÓN DE ACCESOS</p>
          <h1>Confirmaciones</h1>
          <span>Historial completo de solicitudes mayoristas y su estado.</span>
        </div>
      </header>
      <section className="admin-panel-card">
        <div className="admin-card-header">
          <div>
            <h2>{totalClients} clientes registrados</h2>
            <p>
              {counts.pendiente} pendientes · {counts.aprobado} aprobados ·{" "}
              {counts.rechazado} rechazados
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 border-b border-gray-100 p-4">
          {filters.map(([status, label, count]) => (
            <button
              key={status}
              aria-pressed={filter === status}
              className={`rounded-full px-4 py-2 text-xs font-bold ${filter === status ? "bg-[#111111] text-white" : "bg-gray-100 text-gray-600"}`}
              onClick={() => {
                setFilter(status);
                setPage(1);
              }}
            >
              {label} ({count})
            </button>
          ))}
        </div>
        <form className="flex gap-2 border-b border-gray-100 p-4" onSubmit={(event) => { event.preventDefault(); setSubmittedSearch(search.trim()); setPage(1); }}>
          <input className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-black" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar por nombre, apellido, email o teléfono" />
          <button className="rounded-lg bg-black px-4 py-2 text-xs font-bold text-white">Buscar</button>
          {submittedSearch && <button type="button" className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-bold" onClick={() => { setSearch(""); setSubmittedSearch(""); setPage(1); }}>Limpiar</button>}
        </form>
        {update.isError && <p role="alert" className="p-4 text-sm text-red-700">{update.error.message}</p>}
        {submittedSearch && users.data && (
          <p className="px-4 py-2 text-xs text-gray-600" role="status">
            {users.data.total} resultados para «{submittedSearch}»
          </p>
        )}
        {users.isError ? (
          <div className="admin-status" role="alert">No se pudieron cargar los registros.</div>
        ) : users.isLoading ? (
          <div className="admin-status">
            <span className="loader" />
          </div>
        ) : !visible.length ? (
          <div className="admin-status">
            <strong>{submittedSearch ? "No encontramos clientes con esa búsqueda" : "No hay clientes en este estado"}</strong>
          </div>
        ) : (
          <div className="admin-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th>Contacto</th>
                  <th>Ubicación</th>
                  <th>Canal de venta</th>
                  <th>Fecha</th>
                  <th>Estado</th>
                  <th>Tipo de aprobación</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <strong>
                        {[user.nombre, user.apellido].filter(Boolean).join(" ")}
                      </strong>
                      {!user.apellido?.trim() && (
                        <small className="font-bold text-amber-700">
                          Falta apellido
                        </small>
                      )}
                      <small>Cuenta web #{user.id}</small>
                    </td>
                    <td>
                      {user.email}
                      <small>{user.telefono || "Sin teléfono"}</small>
                    </td>
                    <td>
                      {user.localidad_partido || "No informado"}
                      <small>{user.provincia || "Sin provincia"}</small>
                    </td>
                    <td>
                      {channelLabels[user.canal_venta || ""] || "No informado"}
                      {user.tienda_online_url && (
                        <a
                          className="block text-xs text-[#111111]"
                          href={user.tienda_online_url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Ver tienda ↗
                        </a>
                      )}
                    </td>
                    <td>
                      {new Date(user.creado_en).toLocaleDateString("es-AR")}
                    </td>
                    <td>
                      <span
                        className={`admin-state ${user.estado_registro === "aprobado" ? "active" : ""}`}
                      >
                        {labels[user.estado_registro]}
                      </span>
                    </td>
                    <td>
                      {user.tipo_aprobacion
                        ? approvalLabels[user.tipo_aprobacion]
                        : user.estado_registro === "aprobado" ? "Sin identificar" : "—"}
                    </td>
                    <td>
                      <div className="flex gap-2">
                        {user.estado_registro !== "aprobado" && (
                          <button
                            className="rounded-md bg-emerald-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
                            disabled={update.isPending}
                            onClick={() =>
                              update.mutate({ id: user.id, estado: "aprobado" })
                            }
                          >
                            Aprobar
                          </button>
                        )}
                        {user.estado_registro !== "rechazado" && (
                          <button
                            className="rounded-md bg-neutral-200 px-3 py-2 text-xs font-bold text-neutral-800 disabled:opacity-50"
                            disabled={update.isPending}
                            onClick={() =>
                              update.mutate({
                                id: user.id,
                                estado: "rechazado",
                              })
                            }
                          >
                            Rechazar
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {users.data && <Pagination page={page} totalPages={users.data.total_paginas} onPageChange={setPage} />}
      </section>
    </div>
  );
}
