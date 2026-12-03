import { useCallback, useEffect, useState } from "react";
import { useCatalogFilters, useProducts } from "../../hooks/useCatalog";
import { CatalogFilters } from "./CatalogFilters";
import { ProductCard } from "./ProductCard";
import { CompactProductCard } from "./CompactProductCard";
import { MobileStylePicker } from "./MobileStylePicker";
import { useShoppingTools } from "../../context/ShoppingToolsContext";
import { useAuth } from "../../context/AuthContext";
import type { Product } from "../../types/catalog";
import { useSearchParams } from "react-router-dom";

type Props = {
  search: string;
  submittedSearch: string;
  searchToken: number;
  onClearSearch: () => void;
  requestedCategory: { name: string; token: number };
};

function PersonalProductRail({
  eyebrow,
  title,
  subtitle,
  products,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  products: Product[];
}) {
  return (
    <section className="mt-10 border-y border-neutral-200 bg-white py-7">
      <div className="mb-6 flex items-end justify-between gap-5">
        <div>
          <p className="text-[9px] font-semibold uppercase tracking-[.22em] text-neutral-500">
            {eyebrow}
          </p>
          <h3 className="mt-2 font-serif text-3xl font-semibold">{title}</h3>
        </div>
        <span className="hidden text-xs text-neutral-500 sm:block">
          {subtitle}
        </span>
      </div>
      <div className="grid auto-cols-[minmax(260px,320px)] grid-flow-col gap-3 overflow-x-auto pb-3">
        {products.map((product) => (
          <CompactProductCard key={product.id} product={product} />
        ))}
      </div>
    </section>
  );
}

export function Catalog({
  search,
  submittedSearch,
  searchToken,
  onClearSearch,
  requestedCategory,
}: Props) {
  const [searchParams, setSearchParams] = useSearchParams();
  const pageFromUrl = Math.max(
    Number.parseInt(searchParams.get("pagina") || "1", 10) || 1,
    1,
  );
  const [category, setCategory] = useState(""),
    [subcategory, setSubcategory] = useState(""),
    [brand, setBrand] = useState(""),
    [order, setOrder] = useState("recientes");
  const page = pageFromUrl;
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const tools = useShoppingTools();
  const { user } = useAuth();
  const filters = useCatalogFilters();
  const products = useProducts({
    buscar: submittedSearch,
    categoriaId: submittedSearch ? "" : category,
    subcategoriaId: submittedSearch ? "" : subcategory,
    marcaId: submittedSearch ? "" : brand,
    orden: order,
    page,
    limit: 12,
  });
  const changePage = useCallback((nextPage: number) => {
    const normalizedPage = Math.max(nextPage, 1);
    setSearchParams((current) => {
      const updated = new URLSearchParams(current);
      if (normalizedPage === 1) updated.delete("pagina");
      else updated.set("pagina", String(normalizedPage));
      return updated;
    }, { replace: true });
  }, [setSearchParams]);
  const resetPage = useCallback(() => changePage(1), [changePage]);
  const update = (callback: () => void) => {
    callback();
    resetPage();
  };
  const clear = () => {
    setCategory("");
    setSubcategory("");
    setBrand("");
    resetPage();
    onClearSearch();
  };

  useEffect(() => {
    if (!searchToken || !submittedSearch) return;
    // El buscador del encabezado siempre recorre el catálogo completo.
    // Al iniciar una búsqueda no conserva filtros ni la página actual. Cuando
    // se vacía el término, no vuelve a ejecutar este reinicio y puede restaurar
    // la ubicación desde la que el cliente empezó a buscar.
    setCategory("");
    setSubcategory("");
    setBrand("");
    setMobileExpanded(true);
  }, [searchToken, submittedSearch]);

  useEffect(() => {
    if (!filters.data) return;
    // Al entrar en /catalogo desde una colección, Catalog conserva su estado
    // montado. Restablecemos todo para que “Catálogo” sea realmente completo.
    if (!requestedCategory.name) {
      setCategory("");
      setSubcategory("");
      setBrand("");
      setMobileExpanded(true);
      if (!submittedSearch) onClearSearch();
      return;
    }
    const normalize = (value: string) =>
      value
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLocaleLowerCase("es");
    const normalized = normalize(requestedCategory.name);
    const match = filters.data.categorias.find((item) =>
      normalize(item.nombre).includes(normalized),
    );
    if (!match) return;
    setCategory(String(match.id));
    setSubcategory("");
    setMobileExpanded(true);
  }, [
    requestedCategory.name,
    requestedCategory.token,
    filters.data,
    onClearSearch,
    submittedSearch,
  ]);

  const showProducts = () => {
    setMobileExpanded(true);
    window.requestAnimationFrame(() =>
      document
        .getElementById("productos-grid")
        ?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  };
  const totalPages = products.data?.total_paginas ?? 0;
  const firstVisiblePage =
    totalPages <= 4 ? 1 : Math.min(Math.max(1, page - 1), totalPages - 3);
  const visiblePages = Array.from(
    { length: Math.min(4, totalPages) },
    (_, index) => firstVisiblePage + index,
  );

  return (
    <section
      id="catalogo"
      className="relative overflow-hidden bg-white px-4 py-16 sm:px-6 lg:px-[7vw] lg:py-28"
    >
      <div className="pointer-events-none absolute -left-32 top-40 size-80 rounded-full bg-neutral-100/60 blur-3xl" />
      <div className="pointer-events-none absolute -right-24 bottom-24 size-72 rounded-full bg-neutral-100/60 blur-3xl" />
      <div className="relative mx-auto max-w-360">
        <header className="relative mb-10 !min-h-0 !flex-nowrap !border-0 !bg-transparent !p-0">
          <div className="max-w-180">
            <p className="mb-3 text-[10px] font-semibold tracking-[0.25em] text-neutral-500">
              COLECCIÓN MAYORISTA
            </p>
            <h2 className="font-serif text-4xl font-semibold leading-tight tracking-tight text-neutral-950 sm:text-6xl">
              Elegí tu próxima
              <br />
              <span className="italic font-normal text-neutral-500">
                colección.
              </span>
            </h2>
            <p className="mt-4 max-w-150 text-sm leading-6 text-neutral-500 sm:text-base">
              Descubrí bikinis, pijamas y lencería seleccionados para potenciar
              tu negocio.
            </p>
          </div>
          <div className="pointer-events-none absolute right-4 top-1/2 hidden -translate-y-1/2 rotate-[10deg] lg:block">
            <div className="relative grid size-60 place-items-center rounded-full border border-[#806b58]/35 bg-[#f5f0e9]/50 shadow-[8px_10px_0_rgba(128,107,88,.10),18px_24px_32px_rgba(70,52,36,.12)] backdrop-blur-[2px] xl:size-72">
              <span className="absolute inset-3 rounded-full border border-[#806b58]/35" />
              <div className="relative -rotate-[4deg] text-center text-[#604e3d]/75">
                <span className="block text-[8px] font-bold tracking-[.34em] xl:text-[9px]">
                  PUPAS
                </span>
                <div className="mt-2 flex items-center justify-center gap-2">
                  <span
                    className="text-[10px] text-[#b28a5a] xl:text-xs"
                    aria-hidden="true"
                  >
                    ✦
                  </span>
                  <strong className="font-serif text-2xl leading-[.95] tracking-[.08em] xl:text-3xl">
                    DIRECTO
                  </strong>
                  <span
                    className="text-[10px] text-[#b28a5a] xl:text-xs"
                    aria-hidden="true"
                  >
                    ✦
                  </span>
                </div>
                <span className="mt-1 block text-[10px] font-bold tracking-[.2em] xl:text-xs">
                  DE FÁBRICA
                </span>
              </div>
            </div>
          </div>
        </header>

        <div className="hidden md:block">
          <CatalogFilters
            filters={filters.data}
            hasError={filters.isError}
            category={category}
            subcategory={subcategory}
            brand={brand}
            hasActive={Boolean(
              category || subcategory || brand || search || submittedSearch,
            )}
            onCategory={(value) =>
              update(() => {
                setCategory(value);
                setSubcategory("");
              })
            }
            onSubcategory={(value) => update(() => setSubcategory(value))}
            onBrand={(value) => update(() => setBrand(value))}
            onClear={clear}
          />
        </div>

        <MobileStylePicker
          categories={filters.data?.categorias}
          selectedCategory={category}
          selectedSubcategory={subcategory}
          onSelect={(value) => {
            update(() => {
              setCategory(value);
              setSubcategory("");
            });
            setMobileExpanded(true);
          }}
          onSubcategory={(value) => {
            update(() => setSubcategory(value));
            setMobileExpanded(true);
          }}
        />

        {user && tools.favorites.length > 0 && (
          <PersonalProductRail
            eyebrow="TU SELECCIÓN"
            title="Mis favoritos"
            subtitle="Tus elegidos siempre a mano"
            products={tools.favorites}
          />
        )}
        {user && tools.recent.length > 0 && (
          <PersonalProductRail
            eyebrow="TU RECORRIDO"
            title="Vistos recientemente"
            subtitle="Retomá donde lo dejaste"
            products={tools.recent}
          />
        )}

        {!mobileExpanded && (
          <button
            type="button"
            className="mt-5 flex w-full items-center justify-center gap-3 bg-neutral-800 px-5 py-4 text-xs font-bold uppercase tracking-[.12em] text-white md:hidden"
            onClick={() => {
              clear();
              showProducts();
            }}
          >
            Ver todos los productos <span aria-hidden="true">↓</span>
          </button>
        )}

        <div className={`${mobileExpanded ? "block" : "hidden"} md:block`}>
          <div
            id="productos-grid"
            className="mb-7 mt-12 scroll-mt-40 flex flex-col gap-4 border-b border-neutral-200 pb-5 sm:flex-row sm:items-end sm:justify-between"
          >
            <div>
              <p className="text-[10px] font-bold tracking-[0.2em] text-neutral-500">
                CATÁLOGO ONLINE
              </p>
              <h3 className="mt-1 font-serif text-3xl font-semibold">
                {submittedSearch
                  ? `Resultados para “${submittedSearch}”`
                  : category
                    ? filters.data?.categorias.find(
                        (item) => String(item.id) === category,
                      )?.nombre || "Productos"
                    : "Todos los productos"}
              </h3>
              <span className="mt-1 block text-sm text-neutral-500">
                {products.data?.total ?? 0} opciones para tu próxima compra
              </span>
            </div>
            <label className="flex items-center gap-3 text-xs font-bold text-[#737373]">
              Ordenar
              <select
                className="h-11 rounded-xl border border-[#e5e5e5] bg-white px-4 text-sm font-medium outline-none focus:border-[#525252]"
                value={order}
                onChange={(event) => update(() => setOrder(event.target.value))}
              >
                <option value="recientes">Más nuevos</option>
                <option value="nombre_asc">Nombre A–Z</option>
                <option value="nombre_desc">Nombre Z–A</option>
                <option value="precio_asc">Menor precio</option>
                <option value="precio_desc">Mayor precio</option>
              </select>
            </label>
          </div>

          {products.isLoading && (
            <div className="grid min-h-80 place-items-center content-center gap-4 text-[#737373]">
              <span className="size-9 animate-spin rounded-full border-3 border-neutral-200 border-t-[#111111]" />
              <h3 className="font-bold">Preparando la colección…</h3>
            </div>
          )}
          {products.isError && (
            <div className="grid min-h-80 place-items-center content-center gap-3 text-center">
              <span className="grid size-12 place-items-center rounded-full bg-neutral-200 text-xl font-bold text-neutral-700">
                !
              </span>
              <h3 className="text-lg font-bold">
                No pudimos cargar la colección
              </h3>
              <p className="text-sm text-gray-500">{products.error.message}</p>
              <button
                className="rounded-full bg-[#111111] px-5 py-2.5 font-bold text-white"
                onClick={() => products.refetch()}
              >
                Reintentar
              </button>
            </div>
          )}
          {!products.isLoading &&
            !products.isError &&
            products.data?.items.length === 0 && (
              <div className="grid min-h-80 place-items-center content-center gap-3 text-center">
                <span className="text-4xl">⌕</span>
                <h3 className="text-lg font-bold">No encontramos productos</h3>
                <p className="text-sm text-gray-500">
                  Probá cambiando la búsqueda o los filtros.
                </p>
                <button
                  className="font-bold text-[#111111] underline"
                  onClick={clear}
                >
                  Ver toda la colección
                </button>
              </div>
            )}

          <div
            className={`grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-3 xl:grid-cols-4 ${products.isFetching ? "opacity-50" : ""}`}
          >
            {products.data?.items.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
          {products.data && totalPages > 1 && (
            <nav
              className="mt-12 flex flex-wrap items-center justify-center gap-2"
              aria-label="Paginación"
            >
              <button
                className="rounded-full border border-[#e5e5e5] bg-white px-4 py-2.5 text-sm font-bold disabled:opacity-40"
                disabled={page === 1}
                onClick={() => changePage(page - 1)}
                aria-label="Página anterior"
              >
                ←
              </button>
              {firstVisiblePage > 1 && (
                <>
                  <button
                    className="hidden size-10 place-items-center border border-[#e5e5e5] bg-white text-sm font-bold sm:grid"
                    onClick={() => changePage(1)}
                  >
                    1
                  </button>
                  <span className="hidden px-1 text-sm text-neutral-400 sm:block">
                    …
                  </span>
                </>
              )}
              {visiblePages.map((pageNumber) => (
                <button
                  key={pageNumber}
                  aria-current={pageNumber === page ? "page" : undefined}
                  className={`grid size-10 place-items-center border text-sm font-bold transition ${pageNumber === page ? "border-black bg-black text-white" : "border-[#e5e5e5] bg-white hover:border-black"}`}
                  onClick={() => changePage(pageNumber)}
                >
                  {pageNumber}
                </button>
              ))}
              {visiblePages.at(-1)! < totalPages && (
                <>
                  <span className="hidden px-1 text-sm text-neutral-400 sm:block">
                    …
                  </span>
                  <button
                    className="hidden size-10 place-items-center border border-[#e5e5e5] bg-white text-sm font-bold sm:grid"
                    onClick={() => changePage(totalPages)}
                  >
                    {totalPages}
                  </button>
                </>
              )}
              <button
                className="rounded-full border border-[#e5e5e5] bg-white px-4 py-2.5 text-sm font-bold disabled:opacity-40"
                disabled={page >= totalPages}
                onClick={() => changePage(page + 1)}
                aria-label="Página siguiente"
              >
                →
              </button>
            </nav>
          )}
        </div>
      </div>
    </section>
  );
}
