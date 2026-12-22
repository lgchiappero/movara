import { TIPOS_FOB, TIPOS_RECUPERABLES, TIPOS_TRIBUTO, type Certeza, type TipoCosto } from "./tipos";
import type { Parametros } from "./parametros";

/** Cálculo de costo y precio por casa, en USD, para las casas de un envío.
 *
 * 1. Las líneas cargadas (reales o cotizadas) se reparten: según su
 *    asignación si la tienen (ej. la mercadería de cada casa); si no, los
 *    tributos según el FOB de cada casa y el resto en partes iguales.
 * 2. Cada tipo que no tiene línea se completa con su estimado (parámetros),
 *    marcado "estimado". Cuando se carga la línea, el estimado deja de usarse.
 *    Los tributos estimados salen del CIF (FOB + flete + seguro):
 *      derecho = tasa × CIF · tasa estadística = tasa × CIF
 *      base IVA = CIF + derecho + tasa estadística
 *      IVA, IVA adicional y percepciones = su tasa × base IVA (recuperables)
 * 3. Por casa: no recuperable, recuperable y total; qué parte es estimada,
 *    cotizada o real; precio mínimo y objetivo (IVA incluido) y la ganancia
 *    contra el precio de lista y el pactado.
 *      precio mínimo  = no recuperable × (1 + IVA venta) / (1 − IIBB venta)
 *      precio objetivo = no recuperable × (1 + margen) × (1 + IVA) / (1 − IIBB)
 *      ganancia = precio × (1 − IIBB) / (1 + IVA) − no recuperable */

export type LineaCalculo = {
  id: string;
  tipo: TipoCosto;
  recuperable: boolean;
  certeza: Certeza;
  importeUSD: number;
  /** Reparto cargado (unidad → USD). Null: se reparte según el tipo. */
  asignacion: { unidadId: string; importeUSD: number }[] | null;
};

export type UnidadCalculo = {
  id: string;
  precioListaUSD: number | null;
  precioPactadoUSD: number | null;
};

export type Parte = {
  tipo: TipoCosto;
  recuperable: boolean;
  certeza: Certeza;
  usd: number;
  /** Id de la línea de costo; null si es un estimado. */
  lineaId: string | null;
};

export type PorCerteza = Record<Certeza, number>;

export type Ganancia = { precio: number; ganancia: number; margen: number | null };

export type ResultadoUnidad = {
  unidadId: string;
  fob: number;
  /** Parte del FOB del envío (0 a 1): reparte los tributos. */
  participacionFob: number;
  partes: Parte[];
  noRecuperable: number;
  recuperable: number;
  total: number;
  /** Cuánto del total es estimado, cotizado o real (USD). */
  porCerteza: PorCerteza;
  precioMinimo: number;
  precioObjetivo: number;
  conPrecioLista: Ganancia | null;
  conPrecioPactado: Ganancia | null;
};

export type ResultadoEnvio = {
  unidades: ResultadoUnidad[];
  totales: { fob: number; cif: number; noRecuperable: number; recuperable: number; total: number; porCerteza: PorCerteza };
  /** Tipos que se completaron con su estimado. */
  estimados: TipoCosto[];
};

const ceroCerteza = (): PorCerteza => ({ estimado: 0, cotizado: 0, real: 0 });
const suma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Grupos de estimados por envío: un grupo deja de estimarse en cuanto hay
 * una línea de cualquiera de sus tipos. */
const GRUPOS_ESTIMADOS_ENVIO: { clave: "flete_maritimo" | "seguro" | "despacho_honorarios" | "deposito_fiscal" | "flete_interno"; tipo: TipoCosto; tipos: TipoCosto[] }[] = [
  { clave: "flete_maritimo", tipo: "flete_maritimo", tipos: ["flete_maritimo"] },
  { clave: "seguro", tipo: "seguro", tipos: ["seguro"] },
  { clave: "despacho_honorarios", tipo: "despacho_honorarios", tipos: ["despacho_honorarios", "agencia_maritima", "terminal_puerto"] },
  { clave: "deposito_fiscal", tipo: "deposito_fiscal", tipos: ["deposito_fiscal"] },
  { clave: "flete_interno", tipo: "flete_interno", tipos: ["flete_interno"] },
];

export function factorPrecioVenta(p: Pick<Parametros, "ivaVenta" | "iibbVenta">): number {
  return (1 + p.ivaVenta) / (1 - p.iibbVenta);
}

/** Ganancia contra un precio de venta (IVA incluido). Margen sobre el costo. */
export function gananciaContra(precio: number, noRecuperable: number, p: Pick<Parametros, "ivaVenta" | "iibbVenta">): Ganancia {
  const ganancia = (precio * (1 - p.iibbVenta)) / (1 + p.ivaVenta) - noRecuperable;
  return { precio, ganancia, margen: noRecuperable > 0 ? ganancia / noRecuperable : null };
}

export function calcularEnvio(unidades: UnidadCalculo[], lineas: LineaCalculo[], p: Parametros): ResultadoEnvio {
  const ids = unidades.map((u) => u.id);
  const n = ids.length;
  const partes: Record<string, Parte[]> = Object.fromEntries(ids.map((id) => [id, []]));
  const estimados: TipoCosto[] = [];
  const vacio: ResultadoEnvio = { unidades: [], totales: { fob: 0, cif: 0, noRecuperable: 0, recuperable: 0, total: 0, porCerteza: ceroCerteza() }, estimados };
  if (n === 0) return vacio;

  const agregar = (unidadId: string, parte: Parte) => partes[unidadId]?.push(parte);
  const iguales = (usd: number) => ids.map((id) => ({ unidadId: id, importeUSD: usd / n }));
  const tiene = (tipos: TipoCosto[]) => lineas.some((l) => tipos.includes(l.tipo));
  const totalTipo = (tipo: TipoCosto) => suma(lineas.filter((l) => l.tipo === tipo).map((l) => l.importeUSD));

  function repartirLinea(l: LineaCalculo, porFob?: Record<string, number>) {
    const reparto = l.asignacion ?? (porFob ? ids.map((id) => ({ unidadId: id, importeUSD: l.importeUSD * porFob[id] })) : iguales(l.importeUSD));
    for (const r of reparto) agregar(r.unidadId, { tipo: l.tipo, recuperable: l.recuperable, certeza: l.certeza, usd: r.importeUSD, lineaId: l.id });
  }
  function estimar(tipo: TipoCosto, reparto: { unidadId: string; importeUSD: number }[]) {
    if (suma(reparto.map((r) => r.importeUSD)) === 0) return;
    estimados.push(tipo);
    for (const r of reparto) agregar(r.unidadId, { tipo, recuperable: TIPOS_RECUPERABLES.includes(tipo), certeza: "estimado", usd: r.importeUSD, lineaId: null });
  }

  // 1. FOB de cada casa (mercadería, traslado a puerto, extras de fábrica).
  for (const l of lineas.filter((l) => TIPOS_FOB.includes(l.tipo))) repartirLinea(l);
  const fob: Record<string, number> = Object.fromEntries(ids.map((id) => [id, suma(partes[id].map((x) => x.usd))]));
  const fobTotal = suma(Object.values(fob));
  const participacion: Record<string, number> = Object.fromEntries(ids.map((id) => [id, fobTotal > 0 ? fob[id] / fobTotal : 1 / n]));

  // 2. El resto de las líneas (los tributos, según el FOB).
  for (const l of lineas.filter((l) => !TIPOS_FOB.includes(l.tipo))) repartirLinea(l, TIPOS_TRIBUTO.includes(l.tipo) ? participacion : undefined);

  // 3. Estimados de envío y por unidad.
  for (const g of GRUPOS_ESTIMADOS_ENVIO) {
    const est = p.estimadosEnvio[g.clave];
    if (!tiene(g.tipos) && est) estimar(g.tipo, iguales(est));
  }
  for (const tipo of ["otros", "instalacion"] as const) {
    const est = p.estimadosUnidad[tipo];
    if (!tiene([tipo]) && est) estimar(tipo, ids.map((id) => ({ unidadId: id, importeUSD: est })));
  }

  // 4. Tributos estimados sobre el CIF.
  const fleteTotal = tiene(["flete_maritimo"]) ? totalTipo("flete_maritimo") : (p.estimadosEnvio.flete_maritimo ?? 0);
  const seguroTotal = tiene(["seguro"]) ? totalTipo("seguro") : (p.estimadosEnvio.seguro ?? 0);
  const cif = fobTotal + fleteTotal + seguroTotal;
  const derecho = tiene(["derecho_importacion"]) ? totalTipo("derecho_importacion") : p.derechoImportacion * cif;
  const tasa = tiene(["tasa_estadistica"]) ? totalTipo("tasa_estadistica") : p.tasaEstadistica * cif;
  const baseIva = cif + derecho + tasa;
  const tributos: [TipoCosto, number][] = [
    ["derecho_importacion", derecho],
    ["tasa_estadistica", tasa],
    ["iva_importacion", p.ivaImportacion * baseIva],
    ["iva_adicional", p.ivaAdicional * baseIva],
    ["percepcion_ganancias", p.percepcionGanancias * baseIva],
    ["percepcion_iibb", p.percepcionIibb * baseIva],
  ];
  for (const [tipo, total] of tributos) {
    if (!tiene([tipo])) estimar(tipo, ids.map((id) => ({ unidadId: id, importeUSD: total * participacion[id] })));
  }

  // 5. Resultado por casa.
  const factor = factorPrecioVenta(p);
  const resultados = unidades.map((u): ResultadoUnidad => {
    const ps = partes[u.id];
    const noRecuperable = suma(ps.filter((x) => !x.recuperable).map((x) => x.usd));
    const recuperable = suma(ps.filter((x) => x.recuperable).map((x) => x.usd));
    const porCerteza = ceroCerteza();
    for (const x of ps) porCerteza[x.certeza] += x.usd;
    return {
      unidadId: u.id,
      fob: fob[u.id],
      participacionFob: participacion[u.id],
      partes: ps,
      noRecuperable,
      recuperable,
      total: noRecuperable + recuperable,
      porCerteza,
      precioMinimo: noRecuperable * factor,
      precioObjetivo: noRecuperable * (1 + p.margenObjetivo) * factor,
      conPrecioLista: u.precioListaUSD != null ? gananciaContra(u.precioListaUSD, noRecuperable, p) : null,
      conPrecioPactado: u.precioPactadoUSD != null ? gananciaContra(u.precioPactadoUSD, noRecuperable, p) : null,
    };
  });

  const porCertezaTotal = ceroCerteza();
  for (const r of resultados) for (const c of ["estimado", "cotizado", "real"] as const) porCertezaTotal[c] += r.porCerteza[c];
  return {
    unidades: resultados,
    totales: {
      fob: fobTotal,
      cif,
      noRecuperable: suma(resultados.map((r) => r.noRecuperable)),
      recuperable: suma(resultados.map((r) => r.recuperable)),
      total: suma(resultados.map((r) => r.total)),
      porCerteza: porCertezaTotal,
    },
    estimados,
  };
}

/** Porcentaje (0 a 100) de cada certeza sobre el total. */
export function porcentajes(c: PorCerteza): PorCerteza {
  const t = c.estimado + c.cotizado + c.real;
  if (t <= 0) return ceroCerteza();
  return { estimado: (c.estimado / t) * 100, cotizado: (c.cotizado / t) * 100, real: (c.real / t) * 100 };
}

/** USD de un importe: si es en pesos, con su tipo de cambio o el de referencia. */
export function aUSD(importe: number, moneda: string, tipoCambio: number | null | undefined, tipoCambioReferencia: number): number {
  if (moneda !== "ARS") return importe;
  const tc = tipoCambio && tipoCambio > 0 ? tipoCambio : tipoCambioReferencia;
  return importe / tc;
}
