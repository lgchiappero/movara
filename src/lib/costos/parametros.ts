import { z } from "zod";

/** Parámetros de costos y precios (tabla parametros_costos, una fila). Tasas
 * como fracción: 0,105 = 10,5 %. */
export type Parametros = {
  ivaVenta: number;
  iibbVenta: number;
  margenObjetivo: number;
  derechoImportacion: number;
  tasaEstadistica: number;
  ivaImportacion: number;
  ivaAdicional: number;
  percepcionGanancias: number;
  percepcionIibb: number;
  /** ARS por USD, para los costos en pesos que no traen su tipo de cambio. */
  tipoCambioReferencia: number;
  /** Fecha de esa cotización (YYYY-MM-DD) y de dónde sale (ej. "BNA venta oficial (cierre)"). */
  tipoCambioFecha: string | null;
  tipoCambioFuente: string | null;
  /** Estimados por envío (USD), cuando un tipo no tiene línea cargada. */
  estimadosEnvio: EstimadosEnvio;
  /** Estimados por unidad (USD). */
  estimadosUnidad: EstimadosUnidad;
  /** Precio de lista base por modelo ("Flex 38"), USD con IVA. */
  precioBaseModelos: Record<string, number>;
  /** Claves de los parámetros "a confirmar". */
  aConfirmar: string[];
};

const usd = z.number().min(0).max(10_000_000);
const estimadosEnvioSchema = z
  .object({
    flete_maritimo: usd,
    seguro: usd,
    /** Despacho: honorarios + agencia + terminal + servicios (grupo). */
    despacho_honorarios: usd,
    deposito_fiscal: usd,
    flete_interno: usd,
  })
  .partial()
  .strict();
const estimadosUnidadSchema = z.object({ otros: usd, instalacion: usd }).partial().strict();
export type EstimadosEnvio = z.infer<typeof estimadosEnvioSchema>;
export type EstimadosUnidad = z.infer<typeof estimadosUnidadSchema>;

/** Valores por defecto (los mismos que carga el SQL de la etapa 2). Los
 * estimados de envío son de la primera importación (40HQ con 2 casas). */
export const PARAMETROS_POR_DEFECTO: Parametros = {
  ivaVenta: 0.105,
  iibbVenta: 0.045,
  margenObjetivo: 0.35,
  derechoImportacion: 0.126,
  tasaEstadistica: 0.03,
  ivaImportacion: 0.105,
  ivaAdicional: 0.1,
  percepcionGanancias: 0.06,
  percepcionIibb: 0.0275,
  tipoCambioReferencia: 1645,
  tipoCambioFecha: "2026-12-17",
  tipoCambioFuente: "BNA venta oficial (cierre)",
  estimadosEnvio: { flete_maritimo: 8750, seguro: 60, despacho_honorarios: 3210, deposito_fiscal: 1736, flete_interno: 2223 },
  estimadosUnidad: { otros: 5 },
  precioBaseModelos: { "Flex 38": 26000 },
  aConfirmar: ["iibbVenta", "tasaEstadistica"],
};

export const ETIQUETA_PARAMETRO: Record<
  Exclude<keyof Parametros, "estimadosEnvio" | "estimadosUnidad" | "precioBaseModelos" | "aConfirmar" | "tipoCambioFecha" | "tipoCambioFuente">,
  string
> = {
  ivaVenta: "IVA de venta",
  iibbVenta: "IIBB sobre la venta",
  margenObjetivo: "Margen objetivo (sobre el costo)",
  derechoImportacion: "Derecho de importación (sobre CIF)",
  tasaEstadistica: "Tasa estadística (sobre CIF)",
  ivaImportacion: "IVA de importación",
  ivaAdicional: "IVA adicional",
  percepcionGanancias: "Percepción de Ganancias",
  percepcionIibb: "Percepción de IIBB",
  tipoCambioReferencia: "Tipo de cambio de referencia (ARS por USD)",
};

const tasa = z.number().min(0).max(1);

/** Edición desde /admin/costos (solo administrador). */
export const parametrosSchema = z
  .object({
    ivaVenta: tasa,
    iibbVenta: tasa.max(0.99),
    margenObjetivo: z.number().min(0).max(10),
    derechoImportacion: tasa,
    tasaEstadistica: tasa,
    ivaImportacion: tasa,
    ivaAdicional: tasa,
    percepcionGanancias: tasa,
    percepcionIibb: tasa,
    tipoCambioReferencia: z.number().positive().max(1_000_000),
    tipoCambioFecha: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha del tipo de cambio inválida")
      .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), "Fecha del tipo de cambio inválida")
      .nullable(),
    tipoCambioFuente: z
      .string()
      .trim()
      .max(120)
      .nullable()
      .transform((v) => (v ? v : null)),
    estimadosEnvio: estimadosEnvioSchema,
    estimadosUnidad: estimadosUnidadSchema,
    precioBaseModelos: z.record(z.string().min(1).max(40), usd),
    aConfirmar: z.array(z.string().min(1).max(40)).max(30),
  })
  .strict();

/** Fecha guardada (Date a medianoche UTC o "YYYY-MM-DD") → "YYYY-MM-DD". */
function soloFecha(v: unknown): string | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  return null;
}

/** "USD 1 = $ 1.645 · BNA venta oficial (cierre) · 17/12/2026". */
export function textoTipoCambio(p: Pick<Parametros, "tipoCambioReferencia" | "tipoCambioFecha" | "tipoCambioFuente">): string {
  const fecha = p.tipoCambioFecha ? p.tipoCambioFecha.split("-").reverse().join("/") : "sin fecha";
  return [`USD 1 = $ ${p.tipoCambioReferencia.toLocaleString("es-AR", { maximumFractionDigits: 2 })}`, p.tipoCambioFuente, fecha].filter(Boolean).join(" · ");
}

/** Lee la fila guardada; lo que falte o no valide toma el valor por defecto. */
export function leerParametros(fila: Partial<Record<keyof Parametros, unknown>> | null | undefined): Parametros {
  const d = PARAMETROS_POR_DEFECTO;
  const num = (v: unknown, def: number) => (typeof v === "number" && Number.isFinite(v) ? v : def);
  const env = estimadosEnvioSchema.safeParse(fila?.estimadosEnvio);
  const uni = estimadosUnidadSchema.safeParse(fila?.estimadosUnidad);
  const base = z.record(z.string(), usd).safeParse(fila?.precioBaseModelos);
  return {
    ivaVenta: num(fila?.ivaVenta, d.ivaVenta),
    iibbVenta: num(fila?.iibbVenta, d.iibbVenta),
    margenObjetivo: num(fila?.margenObjetivo, d.margenObjetivo),
    derechoImportacion: num(fila?.derechoImportacion, d.derechoImportacion),
    tasaEstadistica: num(fila?.tasaEstadistica, d.tasaEstadistica),
    ivaImportacion: num(fila?.ivaImportacion, d.ivaImportacion),
    ivaAdicional: num(fila?.ivaAdicional, d.ivaAdicional),
    percepcionGanancias: num(fila?.percepcionGanancias, d.percepcionGanancias),
    percepcionIibb: num(fila?.percepcionIibb, d.percepcionIibb),
    tipoCambioReferencia: num(fila?.tipoCambioReferencia, d.tipoCambioReferencia),
    // Sin fila: la fecha y la fuente del valor por defecto. Con fila: lo guardado (puede no tener).
    tipoCambioFecha: fila ? soloFecha(fila.tipoCambioFecha) : d.tipoCambioFecha,
    tipoCambioFuente: fila ? (typeof fila.tipoCambioFuente === "string" && fila.tipoCambioFuente ? fila.tipoCambioFuente : null) : d.tipoCambioFuente,
    estimadosEnvio: env.success ? env.data : d.estimadosEnvio,
    estimadosUnidad: uni.success ? uni.data : d.estimadosUnidad,
    precioBaseModelos: base.success ? base.data : d.precioBaseModelos,
    aConfirmar: Array.isArray(fila?.aConfirmar) ? (fila.aConfirmar as unknown[]).filter((x): x is string => typeof x === "string") : d.aConfirmar,
  };
}
