/** Tipos de costo de una casa importada. Cada línea de costo (tabla
 * costos_logistica) tiene un tipo; el cálculo (calculo.ts) usa el tipo para
 * saber si es recuperable, cómo se reparte entre las casas del envío y qué
 * estimado reemplaza. */

export const TIPOS_COSTO = [
  "fob_mercaderia",
  "flete_fabrica_puerto",
  "extras_fabrica",
  "flete_maritimo",
  "seguro",
  "derecho_importacion",
  "tasa_estadistica",
  "iva_importacion",
  "iva_adicional",
  "percepcion_ganancias",
  "percepcion_iibb",
  "iva_servicios",
  "despacho_honorarios",
  "agencia_maritima",
  "terminal_puerto",
  "deposito_fiscal",
  "flete_interno",
  "instalacion",
  "otros",
] as const;
export type TipoCosto = (typeof TIPOS_COSTO)[number];

export const ETIQUETA_TIPO_COSTO: Record<TipoCosto, string> = {
  fob_mercaderia: "Mercadería (FOB)",
  flete_fabrica_puerto: "Traslado fábrica → puerto",
  extras_fabrica: "Extras de fábrica",
  flete_maritimo: "Flete marítimo",
  seguro: "Seguro",
  derecho_importacion: "Derecho de importación",
  tasa_estadistica: "Tasa estadística",
  iva_importacion: "IVA de importación",
  iva_adicional: "IVA adicional",
  percepcion_ganancias: "Percepción de Ganancias",
  percepcion_iibb: "Percepción de IIBB",
  iva_servicios: "IVA de servicios",
  despacho_honorarios: "Honorarios del despachante",
  agencia_maritima: "Agencia marítima",
  terminal_puerto: "Terminal portuaria",
  deposito_fiscal: "Depósito fiscal",
  flete_interno: "Flete interno",
  instalacion: "Instalación",
  otros: "Otros",
};

/** Recuperables por defecto (crédito fiscal): IVA y percepciones. */
export const TIPOS_RECUPERABLES: readonly TipoCosto[] = [
  "iva_importacion",
  "iva_adicional",
  "percepcion_ganancias",
  "percepcion_iibb",
  "iva_servicios",
];

/** Tributos de importación: se reparten según el FOB de cada casa. */
export const TIPOS_TRIBUTO: readonly TipoCosto[] = [
  "derecho_importacion",
  "tasa_estadistica",
  "iva_importacion",
  "iva_adicional",
  "percepcion_ganancias",
  "percepcion_iibb",
];

/** Arman el FOB de cada casa (base del CIF y del reparto de tributos). */
export const TIPOS_FOB: readonly TipoCosto[] = ["fob_mercaderia", "flete_fabrica_puerto", "extras_fabrica"];

export function esTipoCosto(t: string | null | undefined): t is TipoCosto {
  return !!t && (TIPOS_COSTO as readonly string[]).includes(t);
}

/** Tipo de un costo viejo (sin tipo) a partir de su concepto. */
export function tipoDesdeConcepto(concepto: string): TipoCosto {
  const mapa: Record<string, TipoCosto> = {
    flete: "flete_maritimo",
    seguro: "seguro",
    aduana: "derecho_importacion",
    despachante: "despacho_honorarios",
    portuarios: "terminal_puerto",
    vep: "derecho_importacion",
  };
  return mapa[concepto] ?? "otros";
}

/** Concepto (columna vieja, obligatoria) para un tipo nuevo. */
export function conceptoDesdeTipo(tipo: TipoCosto): string {
  if (tipo === "flete_maritimo") return "flete";
  if (tipo === "seguro") return "seguro";
  if (tipo === "despacho_honorarios") return "despachante";
  if (tipo === "terminal_puerto") return "portuarios";
  if ((TIPOS_TRIBUTO as readonly string[]).includes(tipo)) return "aduana";
  return "otro";
}

export const CERTEZAS = ["estimado", "cotizado", "real"] as const;
export type Certeza = (typeof CERTEZAS)[number];
export const ETIQUETA_CERTEZA: Record<Certeza, string> = { estimado: "Estimado", cotizado: "Cotizado", real: "Real" };
