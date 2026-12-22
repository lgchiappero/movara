import { z } from "zod";

/** Ficha de una casa: el detalle que el catálogo del configurador no cubre.
 * La usan igual una Unidad y un ConfiguracionPedido (columna `ficha`), junto
 * con `materiales` y `upgrades`, que son las mismas claves del configurador.
 * Todo es opcional: una ficha se completa de a poco. Cada valor puede llevar
 * su código de proveedor y quedar marcado "a confirmar". */

const texto = (max = 300) =>
  z
    .string()
    .trim()
    .max(max, `Máximo ${max} caracteres`)
    .nullable()
    .optional()
    .transform((v) => (v ? v : null));

/** Un dato con su código de proveedor (si existe) y la marca "a confirmar". */
export const valorSchema = z
  .object({
    valor: texto(),
    codigo: texto(60),
    aConfirmar: z.boolean().optional(),
  })
  .strict();
export type Valor = z.infer<typeof valorSchema>;

const capaSchema = z
  .object({
    material: texto(),
    espesorMm: z.number().int().min(0).max(1000).nullable().optional(),
  })
  .strict();

const ventanaSchema = z
  .object({
    cantidad: z.number().int().min(1).max(50),
    anchoMm: z.number().int().min(1).max(10000),
    altoMm: z.number().int().min(1).max(10000),
    ubicacion: texto(80),
  })
  .strict();

const siNo = z.boolean().nullable().optional();

export const FORMAS_COCINA = ["lineal", "L", "U"] as const;
export const REVESTIMIENTOS = ["liso", "panel_labrado"] as const;
export const INODOROS = ["estandar", "inteligente"] as const;
export const BALCONES = ["frontal", "lateral"] as const;

export const fichaSchema = z
  .object({
    modeloFabrica: valorSchema,
    exterior: z
      .object({
        colorPaneles: valorSchema,
        colorMarcos: valorSchema,
        revestimiento: z.enum(REVESTIMIENTOS).nullable(),
      })
      .partial()
      .strict(),
    piso: z.object({ tipo: valorSchema, color: valorSchema }).partial().strict(),
    interior: z.object({ cielorraso: valorSchema, paredes: valorSchema }).partial().strict(),
    cocina: z
      .object({
        forma: z.enum(FORMAS_COCINA).nullable(),
        colorMuebles: valorSchema,
        colorMesada: valorSchema,
        bacha: valorSchema,
        alacena: siNo,
      })
      .partial()
      .strict(),
    bano: z
      .object({
        amoblamiento: z.number().int().min(1).max(4).nullable(),
        puerta: valorSchema,
        inodoro: z.enum(INODOROS).nullable(),
        banera: siNo,
      })
      .partial()
      .strict(),
    aberturas: z
      .object({
        ventanas: z.array(ventanaSchema).max(20),
        detalleVentanas: texto(), // ej. "DVH con RPT y mosquitero"
        puertaEntrada: valorSchema,
        colorCarpinteria: valorSchema,
      })
      .partial()
      .strict(),
    aislacion: z.object({ techo: capaSchema, paredes: capaSchema, tabiques: capaSchema, piso: capaSchema }).partial().strict(),
    extras: z
      .object({
        balcon: z.enum(BALCONES).nullable(),
        balconSobretecho: siNo,
        galeria: siNo,
        dosAguas: siNo,
        paredVidrio: siNo,
        otros: texto(500),
      })
      .partial()
      .strict(),
    equipamiento: z
      .object({
        calefon: valorSchema,
        palancasHidraulicas: z.number().int().min(0).max(20).nullable(),
        electrico: valorSchema,
      })
      .partial()
      .strict(),
    /** Datos que faltan cargar, en texto (ej. "cielorraso", "fotos"). */
    aCompletar: z.array(z.string().trim().min(1).max(80)).max(30),
    notas: texto(2000),
  })
  .partial()
  .strict();

export type Ficha = z.infer<typeof fichaSchema>;
/** Ficha tal como la edita un formulario (todo opcional, antes de validar). */
export type FichaEntrada = z.input<typeof fichaSchema>;
export type ValorEntrada = z.input<typeof valorSchema>;

/** Lee una ficha guardada (JSON de la base). Si no valida, devuelve una ficha
 * vacía: nunca rompe la página por un dato viejo o mal cargado. */
export function leerFicha(raw: unknown): Ficha {
  const r = fichaSchema.safeParse(raw ?? {});
  return r.success ? r.data : {};
}

export const ETIQUETA_FORMA_COCINA: Record<(typeof FORMAS_COCINA)[number], string> = { lineal: "Lineal", L: "En L", U: "En U" };
export const ETIQUETA_REVESTIMIENTO: Record<(typeof REVESTIMIENTOS)[number], string> = { liso: "Liso", panel_labrado: "Panel labrado" };
export const ETIQUETA_INODORO: Record<(typeof INODOROS)[number], string> = { estandar: "Estándar", inteligente: "Inteligente" };
export const ETIQUETA_BALCON: Record<(typeof BALCONES)[number], string> = { frontal: "Frontal", lateral: "Lateral" };

/** "Gris claro (cód. 8915) · a confirmar", o null si no hay dato. */
export function textoValor(v: ValorEntrada | undefined | null): string | null {
  if (!v?.valor && !v?.codigo) return null;
  const partes = [v.valor, v.codigo ? `cód. ${v.codigo}` : null].filter(Boolean);
  const base = v.valor && v.codigo ? `${v.valor} (cód. ${v.codigo})` : partes.join(" ");
  return v.aConfirmar ? `${base} · a confirmar` : base;
}

export function textoCapa(c: { material?: string | null; espesorMm?: number | null } | undefined): string | null {
  if (!c?.material && c?.espesorMm == null) return null;
  return [c.material, c.espesorMm != null ? `${c.espesorMm} mm` : null].filter(Boolean).join(" ");
}
