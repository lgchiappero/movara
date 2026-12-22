import type { Prisma, PrismaClient } from "@prisma/client";
import { configuracionDeUnidad, derivadosUnidad } from "./configuracion";

type Cliente = Prisma.TransactionClient | PrismaClient;

const SELECT = {
  id: true,
  numeroUnidad: true,
  numeroFabrica: true,
  color: true,
  modelo: true,
  estadoComercial: true,
  notas: true,
  configuracion: true,
  materiales: true,
  upgrades: true,
  ficha: true,
} as const;

type FilaUnidad = Prisma.UnidadGetPayload<{ select: typeof SELECT }>;

function calcular(u: FilaUnidad) {
  return derivadosUnidad({ ...u, configuracionLibre: u.configuracion }, configuracionDeUnidad(u));
}

/** Recalcula y guarda el código de configuración y el texto de búsqueda de
 * una unidad (después de crearla o de cambiar su ficha, color, modelo…). */
export async function guardarDerivadosUnidad(tx: Cliente, id: string): Promise<{ codigoConfiguracion: string; textoBusqueda: string } | null> {
  const u = await tx.unidad.findUnique({ where: { id }, select: SELECT });
  if (!u) return null;
  const d = calcular(u);
  await tx.unidad.update({ where: { id }, data: d });
  return d;
}

/** Completa las unidades que todavía no tienen texto de búsqueda (las de
 * antes de la ficha). Se llama al abrir el listado; no hace nada si ya están. */
export async function completarDerivadosPendientes(cliente: Cliente, limite = 200): Promise<number> {
  const pendientes = await cliente.unidad.findMany({ where: { textoBusqueda: "" }, select: SELECT, take: limite });
  for (const u of pendientes) await cliente.unidad.update({ where: { id: u.id }, data: calcular(u) });
  return pendientes.length;
}
