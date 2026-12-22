import type { CostoLogisticaInput } from "@/lib/validators/cobranza";
import { prorratear } from "@/lib/cobranza/logistica";
import { aUSD } from "./calculo";
import { conceptoDesdeTipo, tipoDesdeConcepto, TIPOS_RECUPERABLES, type TipoCosto } from "./tipos";

type Resultado<T> = { ok: true; value: T } | { ok: false; error: string; status: number };

export type DatosLinea = {
  concepto: string;
  tipo: TipoCosto;
  recuperable: boolean;
  certeza: string;
  tipoCambio: number | null;
  importeUSD: number;
  documentoId: string | null;
  prorrateado: boolean;
  /** Reparto a guardar (en la moneda del costo). */
  prorrateos: { unidadId: string; importe: number }[];
};

/** Campos de una línea de costo a partir del formulario: tipo (o el del
 * concepto viejo), recuperable (por defecto según el tipo), importe en USD,
 * documento de origen y reparto (asignado a una casa, en partes iguales o
 * según el tipo). El documento y la casa tienen que ser de ese envío. */
export function datosLineaCosto(
  data: CostoLogisticaInput,
  envio: { unidades: { id: string }[]; documentos?: { id: string }[] },
  tipoCambioReferencia: number,
): Resultado<DatosLinea> {
  const tipo = data.tipo ?? tipoDesdeConcepto(data.concepto ?? "otro");
  const unidadIds = envio.unidades.map((u) => u.id);
  if (data.documentoId && !(envio.documentos ?? []).some((d) => d.id === data.documentoId)) {
    return { ok: false, error: "El documento de origen no es de este envío", status: 400 };
  }
  if (data.asignarA && !unidadIds.includes(data.asignarA)) {
    return { ok: false, error: "La unidad asignada no es de este envío", status: 400 };
  }
  if (data.prorratear && !data.asignarA && unidadIds.length === 0) {
    return { ok: false, error: "El envío no tiene unidades para prorratear el costo", status: 400 };
  }
  const prorrateos = data.asignarA
    ? [{ unidadId: data.asignarA, importe: data.importe }]
    : data.prorratear
      ? prorratear(data.importe, unidadIds)
      : [];
  return {
    ok: true,
    value: {
      concepto: data.concepto ?? conceptoDesdeTipo(tipo),
      tipo,
      recuperable: data.recuperable ?? TIPOS_RECUPERABLES.includes(tipo),
      certeza: data.certeza,
      tipoCambio: data.moneda === "ARS" ? data.tipoCambio : null,
      importeUSD: aUSD(data.importe, data.moneda, data.tipoCambio, tipoCambioReferencia),
      documentoId: data.documentoId,
      prorrateado: prorrateos.length > 0,
      prorrateos,
    },
  };
}
