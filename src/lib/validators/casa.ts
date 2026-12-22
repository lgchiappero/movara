import { z } from "zod";
import { fichaSchema } from "@/lib/casa/ficha";
import { ESTADOS_COMERCIALES } from "@/lib/casa/configuracion";
import { upgradeKeysValidos } from "@/lib/validators/admin-pedido-espacio";

/** Materiales con las claves del configurador: id de una opción del
 * catálogo o texto libre (como en el pedido). Vacío = null. */
const materialesSchema = z.record(
  z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{0,39}$/, "Clave de material inválida"),
  z
    .string()
    .trim()
    .max(200)
    .nullable()
    .transform((v) => (v ? v : null)),
);

/** Ficha y configuración de una unidad (PATCH /api/admin/unidades/[id]/ficha). */
export const fichaUnidadSchema = z
  .object({
    materiales: materialesSchema,
    upgrades: z.array(z.enum(upgradeKeysValidos)).max(30),
    ficha: fichaSchema,
    estadoComercial: z.enum(ESTADOS_COMERCIALES),
  })
  .strict();
export type FichaUnidadInput = z.infer<typeof fichaUnidadSchema>;

/** Ficha de un pedido (PATCH /api/admin/configuraciones/[id]/ficha): los
 * materiales y extras del pedido se editan en su propio formulario. */
export const fichaPedidoSchema = z.object({ ficha: fichaSchema }).strict();

/** "Usar esta configuración para un pedido nuevo". */
export const pedidoDesdeUnidadSchema = z.object({ clienteId: z.string().min(1, "Elegí un cliente").max(60) }).strict();
