import Link from "next/link";
import { db } from "@/lib/db";
import { estadoFabricacionOptions, estadoFabricacionLabels, type EstadoFabricacion } from "@/lib/envios/constantes";
import NuevaUnidadForm from "@/components/admin/NuevaUnidadForm";
import PaginacionLinks from "@/components/admin/PaginacionLinks";
import { proximoPasoCorto } from "@/lib/envios/timeline";
import { etiquetaEnvioOpcion, nombreEnvio } from "@/lib/envios/codigo-envio";
import { completarDerivadosPendientes } from "@/lib/casa/derivados-db";
import {
  COLOR_ESTADO_COMERCIAL,
  ESTADOS_COMERCIALES,
  ETIQUETA_ESTADO_COMERCIAL,
  etiquetaEstadoComercial,
  terminosBusqueda,
  type EstadoComercial,
} from "@/lib/casa/configuracion";
import { resumenCobranzaPorUnidad, RESUMEN_COBRANZA_VACIO } from "@/lib/cobranza/resumen-unidad";
import { INDICADORES_UNIDAD, esIndicadorUnidad, whereIndicadorUnidad, type IndicadorUnidad } from "@/lib/indicadores/unidades";
import { formatearSoloFecha } from "@/lib/fecha-ar";
import type { Prisma } from "@prisma/client";
import { getAdminUser } from "@/lib/admin/current-user";
import { isAdmin } from "@/lib/admin/roles";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

export default async function AdminUnidadesPage({
  searchParams,
}: {
  searchParams: Promise<{
    estado?: string;
    clienteId?: string;
    envioId?: string;
    provincia?: string;
    periodo?: string;
    indicador?: string;
    page?: string;
    /** Buscador: cualquier característica (color, código de piso, cocina, extras…). */
    q?: string;
    /** Estado comercial: disponible | reservada | vendida. */
    comercial?: string;
  }>;
}) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  // Las unidades de antes de la ficha no tienen texto de búsqueda: se completa acá.
  await completarDerivadosPendientes(db);
  const terminos = terminosBusqueda(sp.q);
  const comercial = (ESTADOS_COMERCIALES as readonly string[]).includes(sp.comercial ?? "") ? sp.comercial : undefined;

  // "activo" es un valor sintético (no existe como estadoFabricacion real):
  // agrupa todo lo que no está entregado — mismo criterio que "Unidades
  // activas" en el dashboard.
  const estadoWhere =
    sp.estado === "activo"
      ? { estadoFabricacion: { not: "entregado" } }
      : sp.estado
        ? { estadoFabricacion: sp.estado }
        : {};

  // "periodo=mes" filtra por fechaEntrega — pensado para combinarse con
  // estado=entregado (ej. "Entregadas este mes" del dashboard). Sin
  // unidades entregadas no tiene efecto visible, pero no rompe nada.
  // Indicadores del dashboard: ?indicador=… aplica el mismo `where` con el
  // que se cuenta (src/lib/indicadores/unidades.ts). El link viejo
  // estado=entregado&periodo=mes equivale a "entregadas_mes".
  const indicador: IndicadorUnidad | undefined = esIndicadorUnidad(sp.indicador)
    ? sp.indicador
    : sp.periodo === "mes"
      ? "entregadas_mes"
      : undefined;
  const indicadorWhere = indicador ? whereIndicadorUnidad(indicador, new Date()) : {};

  const base: Prisma.UnidadWhereInput = {
    ...estadoWhere,
    ...(sp.clienteId ? { clienteId: sp.clienteId } : {}),
    ...(sp.envioId ? { envioId: sp.envioId } : {}),
    ...(sp.provincia ? { provinciaDestino: sp.provincia } : {}),
    ...(comercial ? { estadoComercial: comercial } : {}),
    ...(terminos.length ? { AND: terminos.map((t) => ({ textoBusqueda: { contains: t } })) } : {}),
  };
  const where: Prisma.UnidadWhereInput = indicador ? { AND: [base, indicadorWhere] } : base;

  const [unidades, totalUnidades, clientes, envios, provinciasRows] = await Promise.all([
    db.unidad.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        cliente: { select: { nombre: true } },
        envio: { select: { id: true, codigo: true, numeroPI: true, fechaEmbarque: true } },
      },
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
    }),
    db.unidad.count({ where }),
    db.cliente.findMany({ orderBy: { nombre: "asc" }, select: { id: true, nombre: true } }),
    db.envio.findMany({ orderBy: { createdAt: "desc" }, select: { id: true, codigo: true, numeroPI: true } }),
    db.unidad.findMany({
      where: { provinciaDestino: { not: null } },
      distinct: ["provinciaDestino"],
      select: { provinciaDestino: true },
      orderBy: { provinciaDestino: "asc" },
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(totalUnidades / PAGE_SIZE));
  const provincias = provinciasRows.map((r) => r.provinciaDestino!).filter(Boolean);
  const hayFiltros = Boolean(sp.estado || sp.clienteId || sp.envioId || sp.provincia || indicador || terminos.length || comercial);

  function buildHref(nuevaPagina: number): string {
    const params = new URLSearchParams();
    if (sp.estado) params.set("estado", sp.estado);
    if (sp.clienteId) params.set("clienteId", sp.clienteId);
    if (sp.envioId) params.set("envioId", sp.envioId);
    if (sp.provincia) params.set("provincia", sp.provincia);
    if (indicador) params.set("indicador", indicador);
    if (sp.q?.trim()) params.set("q", sp.q.trim());
    if (comercial) params.set("comercial", comercial);
    if (nuevaPagina > 1) params.set("page", String(nuevaPagina));
    const qs = params.toString();
    return `/admin/unidades${qs ? `?${qs}` : ""}`;
  }

  // Cobrado y último cobro (cobranza): solo administrador.
  const sesion = await getAdminUser();
  const esAdminLista = !!sesion && isAdmin(sesion.rol);
  const resumenCobranzaMap = esAdminLista
    ? await resumenCobranzaPorUnidad(unidades.map((u) => u.id))
    : new Map<string, typeof RESUMEN_COBRANZA_VACIO>();
  const resumenDe = (id: string) => resumenCobranzaMap.get(id) ?? RESUMEN_COBRANZA_VACIO;
  const proximosPasos = new Map(
    unidades.map((u) => [
      u.id,
      proximoPasoCorto({
        clienteId: u.clienteId,
        modelo: u.modelo,
        precioCliente: u.precioCliente,
        estadoFabricacion: u.estadoFabricacion,
        createdAt: u.createdAt,
        fechaEntrega: u.fechaEntrega,
        fechaEmbarque: u.envio?.fechaEmbarque ?? null,
        primerCobroFecha: resumenDe(u.id).primerCobroFecha,
        primerPagoFabricaFecha: resumenDe(u.id).primerPagoFabricaFecha,
      }),
    ])
  );

  return (
    <div className="max-w-6xl mx-auto px-6 py-12">
      <div className="mb-8 flex items-start justify-between gap-4">
        <div>
          <p className="text-sage-500 text-xs font-bold uppercase tracking-widest mb-1">
            Panel MOVARA
          </p>
          <h1 className="text-2xl font-bold text-[#2F2F2F]">Unidades</h1>
        </div>
        <NuevaUnidadForm
          clientes={clientes}
          envios={envios.map((e) => ({ id: e.id, codigo: e.codigo, numeroPI: e.numeroPI }))}
        />
      </div>

      <form action="/admin/unidades" method="GET" className="flex flex-wrap items-end gap-3 mb-6">
        {/* "periodo=mes" llega desde el dashboard ("Entregadas este mes") y no
            tiene control propio — se conserva al volver a filtrar. */}
        {sp.periodo === "mes" && <input type="hidden" name="periodo" value="mes" />}
        <label className="block space-y-1 min-w-[240px] flex-1">
          <span className="text-xs font-medium text-stone-500">Buscar</span>
          <input
            type="search"
            name="q"
            defaultValue={sp.q ?? ""}
            placeholder="Color, código de piso, cocina, extras, Nº de fábrica…"
            className="w-full rounded-lg border border-[#E5E5E5] px-3 py-2 text-sm text-[#2F2F2F] bg-white"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-stone-500">Comercial</span>
          <select
            name="comercial"
            defaultValue={comercial ?? ""}
            className="rounded-lg border border-[#E5E5E5] px-3 py-2 text-sm text-[#2F2F2F] bg-white"
          >
            <option value="">Todas</option>
            {ESTADOS_COMERCIALES.map((e) => (
              <option key={e} value={e}>
                {ETIQUETA_ESTADO_COMERCIAL[e]}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-stone-500">Estado</span>
          <select
            name="estado"
            defaultValue={sp.estado ?? ""}
            className="rounded-lg border border-[#E5E5E5] px-3 py-2 text-sm text-[#2F2F2F] bg-white"
          >
            <option value="">Todos</option>
            <option value="activo">Activas (todas)</option>
            {estadoFabricacionOptions.map((e) => (
              <option key={e} value={e}>
                {estadoFabricacionLabels[e]}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-stone-500">Cliente</span>
          <select
            name="clienteId"
            defaultValue={sp.clienteId ?? ""}
            className="rounded-lg border border-[#E5E5E5] px-3 py-2 text-sm text-[#2F2F2F] bg-white"
          >
            <option value="">Todos</option>
            {clientes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-stone-500">Envío</span>
          <select
            name="envioId"
            defaultValue={sp.envioId ?? ""}
            className="rounded-lg border border-[#E5E5E5] px-3 py-2 text-sm text-[#2F2F2F] bg-white"
          >
            <option value="">Todos</option>
            {envios.map((e) => (
              <option key={e.id} value={e.id}>
                {etiquetaEnvioOpcion(e)}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-stone-500">Provincia</span>
          <select
            name="provincia"
            defaultValue={sp.provincia ?? ""}
            className="rounded-lg border border-[#E5E5E5] px-3 py-2 text-sm text-[#2F2F2F] bg-white"
          >
            <option value="">Todas</option>
            {provincias.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          className="px-4 py-2 bg-[#2F2F2F] text-white font-medium text-sm rounded-lg hover:bg-[#1a1a1a] transition-colors"
        >
          Filtrar
        </button>
        {hayFiltros && (
          <Link href="/admin/unidades" className="text-sm text-stone-500 hover:text-stone-700 px-1">
            Limpiar filtros
          </Link>
        )}
        {indicador && <input type="hidden" name="indicador" value={indicador} />}
      </form>

      {indicador && (
        <p className="mb-4 text-sm text-stone-600" data-testid="indicador-activo">
          Mostrando: <strong>{INDICADORES_UNIDAD[indicador].label}</strong> ({totalUnidades})
        </p>
      )}

      {unidades.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E5E5E5] p-10 text-center text-stone-500 text-sm">
          {hayFiltros ? "Ninguna unidad coincide con los filtros." : "Todavía no hay unidades cargadas."}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#E5E5E5] overflow-hidden overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E5E5E5] text-left text-stone-500 text-xs uppercase tracking-wide">
                <th className="px-4 py-3 font-medium">N° Unidad</th>
                <th className="px-4 py-3 font-medium">Cliente</th>
                <th className="px-4 py-3 font-medium">Modelo</th>
                <th className="px-4 py-3 font-medium">Configuración</th>
                <th className="px-4 py-3 font-medium">Comercial</th>
                <th className="px-4 py-3 font-medium">Envío</th>
                <th className="px-4 py-3 font-medium">Estado fabricación</th>
                <th className="px-4 py-3 font-medium">Próximo paso</th>
                <th className="px-4 py-3 font-medium">Destino</th>
                <th className="px-4 py-3 font-medium">Precio cliente USD</th>
                {esAdminLista && <th className="px-4 py-3 font-medium">Cobrado</th>}
                {esAdminLista && <th className="px-4 py-3 font-medium">Fecha último cobro</th>}
                <th className="px-4 py-3 font-medium">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {unidades.map((u) => (
                <tr key={u.id} className="border-b border-[#F0F0F0] last:border-0">
                  <td className="px-4 py-3 font-medium text-[#2F2F2F]">{u.numeroUnidad ?? "—"}</td>
                  <td className="px-4 py-3 text-stone-600">{u.cliente.nombre}</td>
                  <td className="px-4 py-3 text-stone-600">{u.modelo ?? "—"}</td>
                  <td className="px-4 py-3 text-stone-600 whitespace-nowrap font-mono text-xs">
                    {u.codigoConfiguracion || "—"}
                    {u.numeroFabrica && <span className="block font-sans text-stone-400">Fábrica {u.numeroFabrica}</span>}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-1 rounded-full text-xs font-bold whitespace-nowrap ${COLOR_ESTADO_COMERCIAL[u.estadoComercial as EstadoComercial] ?? "bg-stone-100 text-stone-600"}`}>
                      {etiquetaEstadoComercial(u.estadoComercial)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-stone-600 whitespace-nowrap">
                    {u.envio ? (
                      <Link href={`/admin/envios/${u.envio.id}`} className="text-sage-600 hover:text-sage-700 font-medium hover:underline">
                        {nombreEnvio(u.envio)}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-1 rounded-full text-xs font-bold bg-stone-100 text-stone-600">
                      {estadoFabricacionLabels[u.estadoFabricacion as EstadoFabricacion] ?? u.estadoFabricacion}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-stone-600">{proximosPasos.get(u.id)}</td>
                  <td className="px-4 py-3 text-stone-600">
                    {[u.localidadDestino, u.provinciaDestino].filter(Boolean).join(", ") || "—"}
                  </td>
                  <td className="px-4 py-3 text-stone-600">
                    {u.precioCliente != null ? `USD ${u.precioCliente.toLocaleString("es-AR")}` : "—"}
                  </td>
                  {esAdminLista && (
                    <td className="px-4 py-3 text-stone-600 whitespace-nowrap">
                      USD {resumenDe(u.id).cobradoUSD.toLocaleString("es-AR")}
                    </td>
                  )}
                  {esAdminLista && (
                    <td className="px-4 py-3 text-stone-600 whitespace-nowrap">
                      {(() => {
                        const f = resumenDe(u.id).ultimoCobroFecha;
                        return f ? formatearSoloFecha(f) : "—";
                      })()}
                    </td>
                  )}
                  <td className="px-4 py-3">
                    <Link
                      href={`/admin/unidades/${u.id}`}
                      className="text-sage-600 hover:text-sage-700 font-medium"
                    >
                      Ver detalle
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <PaginacionLinks page={page} totalPages={totalPages} buildHref={buildHref} />
    </div>
  );
}
