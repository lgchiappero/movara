import { z } from "zod";
import { ESTADOS_ENVIO } from "@/lib/envios/constantes";

const stringOrNull = z.union([z.string(), z.null()]).transform((v) => (v === "" || v === null ? null : v));
const numberOrNull = z.union([z.number(), z.null()]);
const dateOrNull = z.union([z.string(), z.null()]).transform((v) => (v ? new Date(v) : null));

export const envioSchema = z.object({
  // El código ("ENV-001") se genera al crear el envío y no se edita.
  estado: z.enum(ESTADOS_ENVIO),
  proveedor: stringOrNull,
  tipoContenedor: stringOrNull,
  puertoOrigen: stringOrNull,
  numeroPI: stringOrNull,
  numeroBL: stringOrNull,
  numeroContenedor: stringOrNull,

  fechaEmbarque: dateOrNull,
  fechaArriboEstimado: dateOrNull,
  fechaArribo: dateOrNull,

  // Costos: solo los manda (y los guarda) un administrador.
  costoPI: numberOrNull.optional(),
  costoFlete: numberOrNull.optional(),
  costoSeguro: numberOrNull.optional(),
  costoAduana: numberOrNull.optional(),
  costoOtrosInternacional: numberOrNull.optional(),

  notas: stringOrNull,
  puertoDestino: stringOrNull.optional(),
  naviera: stringOrNull.optional(),
  depositoFiscal: stringOrNull.optional(),
  diasTransito: z.union([z.number().int().min(0).max(365), z.null()]).optional(),
  diasLibres: z.union([z.number().int().min(0).max(365), z.null()]).optional(),
});

/** Campos de costo del envío: un vendedor no los ve ni los cambia. */
export const CAMPOS_COSTO_ENVIO = ["costoPI", "costoFlete", "costoSeguro", "costoAduana", "costoOtrosInternacional"] as const;

export type EnvioInput = z.infer<typeof envioSchema>;
