import type { Prisma } from "@prisma/client";

export const PREFIJO_CODIGO_ENVIO = "ENV-";

/** Próximo código correlativo de envío ("ENV-001", "ENV-002"…), dentro de la
 * misma transacción que el create() (mismo patrón que generateNumeroUnidad).
 * El índice único de envios.codigo frena dos altas simultáneas. */
export async function generateCodigoEnvio(tx: Prisma.TransactionClient): Promise<string> {
  const existentes = await tx.envio.findMany({
    where: { codigo: { startsWith: PREFIJO_CODIGO_ENVIO } },
    select: { codigo: true },
  });
  const max = existentes.reduce((acc, e) => {
    const n = parseInt(e.codigo!.slice(PREFIJO_CODIGO_ENVIO.length), 10);
    return Number.isFinite(n) && n > acc ? n : acc;
  }, 0);
  return `${PREFIJO_CODIGO_ENVIO}${String(max + 1).padStart(3, "0")}`;
}

/** Etiqueta de un envío en un selector: el código con su PI; sin código, la
 * PI; sin nada, "Envío" + el final del id (así dos envíos vacíos no se
 * confunden en la lista). */
export function etiquetaEnvioOpcion(e: { id: string; codigo?: string | null; numeroPI: string | null }): string {
  if (e.codigo) return e.numeroPI ? `${e.codigo} · PI ${e.numeroPI}` : e.codigo;
  return e.numeroPI ?? `Envío ${e.id.slice(-6)}`;
}

/** Cómo se nombra un envío en el admin: el código; si todavía no tiene, la PI. */
export function nombreEnvio(e: { codigo: string | null; numeroPI: string | null }): string {
  return e.codigo ?? (e.numeroPI ? `PI ${e.numeroPI}` : "Envío sin código");
}
