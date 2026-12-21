/** Costos logísticos de un envío (USD): flete, seguro, despacho/aduana y
 * otros. La PI no entra: es el costo de la mercadería, no de la logística. */
export type CostosEnvio = {
  costoFlete: number | null;
  costoSeguro: number | null;
  costoAduana: number | null;
  costoOtrosInternacional: number | null;
};

/** Total de los costos logísticos cargados; null si no hay ninguno. */
export function costoLogisticoTotal(c: CostosEnvio): number | null {
  const valores = [c.costoFlete, c.costoSeguro, c.costoAduana, c.costoOtrosInternacional].filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v),
  );
  return valores.length ? valores.reduce((a, b) => a + b, 0) : null;
}

/** Costo logístico por unidad (referencia de costo): el total dividido por
 * la cantidad de unidades del envío. Null sin costos o sin unidades. */
export function costoLogisticoPorUnidad(c: CostosEnvio, cantidadUnidades: number): number | null {
  const total = costoLogisticoTotal(c);
  if (total === null || cantidadUnidades <= 0) return null;
  return total / cantidadUnidades;
}

const usd = new Intl.NumberFormat("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function formatearUsd(valor: number): string {
  return `USD ${usd.format(valor)}`;
}
