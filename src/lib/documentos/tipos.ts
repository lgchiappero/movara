/** Tipo de un documento (documentos_envio / documentos_unidad.tipoDocumento).
 * Los financieros (PI, BL, despacho, factura, cotización) y la carpeta de
 * pagos los ve solo el administrador; las fotos y las inspecciones, también
 * los vendedores. */

export const TIPOS_DOCUMENTO = ["pi", "bl", "despacho", "factura", "cotizacion", "fotos", "inspeccion", "otro"] as const;
export type TipoDocumento = (typeof TIPOS_DOCUMENTO)[number];

export const ETIQUETA_TIPO_DOCUMENTO: Record<TipoDocumento, string> = {
  pi: "PI (Proforma Invoice)",
  bl: "BL (Bill of Lading)",
  despacho: "Despacho de importación",
  factura: "Factura",
  cotizacion: "Cotización",
  fotos: "Fotos",
  inspeccion: "Inspección",
  otro: "Otro",
};

/** Los que el vendedor puede ver y subir en un envío. */
export const TIPOS_DOCUMENTO_VENDEDOR: readonly TipoDocumento[] = ["fotos", "inspeccion"];
const FINANCIEROS: readonly TipoDocumento[] = ["pi", "bl", "despacho", "factura", "cotizacion"];
/** Carpeta de la unidad con comprobantes de pago: solo administrador. */
const SECCION_PAGOS_UNIDAD = "03_pagos";

export function esTipoDocumento(t: unknown): t is TipoDocumento {
  return typeof t === "string" && (TIPOS_DOCUMENTO as readonly string[]).includes(t);
}

type Doc = { tipoDocumento: string | null; seccion: string };

/** ¿Este rol puede ver (o subir) este documento?
 * - admin: todo.
 * - vendedor, en un envío: solo fotos e inspecciones (los documentos de
 *   envío sin tipo son de las carpetas de producción, embarque y despacho).
 * - vendedor, en una unidad: todo menos los financieros y la carpeta 03 de pagos. */
export function puedeVerDocumento(esAdmin: boolean, origen: "envio" | "unidad", d: Doc): boolean {
  if (esAdmin) return true;
  const tipo = esTipoDocumento(d.tipoDocumento) ? d.tipoDocumento : null;
  if (origen === "envio") return tipo !== null && TIPOS_DOCUMENTO_VENDEDOR.includes(tipo);
  if (d.seccion === SECCION_PAGOS_UNIDAD) return false;
  return tipo === null || !FINANCIEROS.includes(tipo);
}

/** Tipos que este rol puede elegir al subir. */
export function tiposDocumentoPermitidos(esAdmin: boolean, origen: "envio" | "unidad"): TipoDocumento[] {
  if (esAdmin) return [...TIPOS_DOCUMENTO];
  return origen === "envio" ? [...TIPOS_DOCUMENTO_VENDEDOR] : TIPOS_DOCUMENTO.filter((t) => !FINANCIEROS.includes(t));
}

export const SOLO_ADMIN_DOCUMENTO = "Ese documento lo ve y lo sube solo un administrador";
