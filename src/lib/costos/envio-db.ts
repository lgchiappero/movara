import type { Prisma, PrismaClient } from "@prisma/client";
import { configuracionDeUnidad } from "@/lib/casa/configuracion";
import { aUSD, calcularEnvio, type LineaCalculo, type ResultadoEnvio } from "./calculo";
import { leerParametros, PARAMETROS_POR_DEFECTO, type Parametros } from "./parametros";
import { precioListaCasa, type PrecioLista } from "./precio-lista";
import { esTipoCosto, tipoDesdeConcepto, type Certeza } from "./tipos";

type Cliente = Prisma.TransactionClient | PrismaClient;

/** Parámetros guardados (o los por defecto si todavía no hay fila). */
export async function obtenerParametros(db: Cliente): Promise<Parametros> {
  const fila = await db.parametrosCostos.findUnique({ where: { id: "unico" } });
  return fila ? leerParametros(fila) : PARAMETROS_POR_DEFECTO;
}

type CostoDb = {
  id: string;
  tipo: string | null;
  concepto: string;
  recuperable: boolean;
  certeza: string;
  moneda: string;
  importe: number;
  tipoCambio: number | null;
  importeUSD: number | null;
  prorrateado: boolean;
  prorrateos: { unidadId: string; importe: number }[];
};

/** Línea de costo de la base → línea del cálculo, en USD. */
export function lineaDesdeCosto(c: CostoDb, p: Pick<Parametros, "tipoCambioReferencia">): LineaCalculo {
  const usd = c.importeUSD ?? aUSD(c.importe, c.moneda, c.tipoCambio, p.tipoCambioReferencia);
  const factor = c.importe !== 0 ? usd / c.importe : 0;
  const certeza: Certeza = c.certeza === "estimado" || c.certeza === "cotizado" ? c.certeza : "real";
  return {
    id: c.id,
    tipo: esTipoCosto(c.tipo) ? c.tipo : tipoDesdeConcepto(c.concepto),
    recuperable: c.recuperable,
    certeza,
    importeUSD: usd,
    asignacion: c.prorrateado && c.prorrateos.length ? c.prorrateos.map((x) => ({ unidadId: x.unidadId, importeUSD: x.importe * factor })) : null,
  };
}

export type CostosDelEnvio = {
  parametros: Parametros;
  resultado: ResultadoEnvio;
  preciosLista: Map<string, PrecioLista>;
};

/** Costo y precio de cada casa de un envío (solo administrador). */
export async function costosDelEnvio(db: Cliente, envioId: string): Promise<CostosDelEnvio | null> {
  const [envio, parametros] = await Promise.all([
    db.envio.findUnique({
      where: { id: envioId },
      select: {
        unidades: { select: { id: true, modelo: true, materiales: true, upgrades: true, ficha: true, precioCliente: true }, orderBy: { createdAt: "asc" } },
        costosLogistica: {
          select: {
            id: true, tipo: true, concepto: true, recuperable: true, certeza: true, moneda: true, importe: true,
            tipoCambio: true, importeUSD: true, prorrateado: true, prorrateos: { select: { unidadId: true, importe: true } },
          },
        },
      },
    }),
    obtenerParametros(db),
  ]);
  if (!envio) return null;
  const preciosLista = new Map(envio.unidades.map((u) => [u.id, precioListaCasa({ modelo: u.modelo, ...configuracionDeUnidad(u) }, parametros)]));
  const resultado = calcularEnvio(
    envio.unidades.map((u) => ({ id: u.id, precioListaUSD: preciosLista.get(u.id)?.total ?? null, precioPactadoUSD: u.precioCliente })),
    envio.costosLogistica.map((c) => lineaDesdeCosto(c, parametros)),
    parametros,
  );
  return { parametros, resultado, preciosLista };
}
