import { getExtrasElegidos, type MaterialesSeleccion } from "@/data/material-catalog";
import { MOVARA_MODELS } from "@/data/configurador-catalog";
import {
  PRECIO_COCINA_AMPLIADA,
  PRECIO_FACHADA,
  PRECIO_INODORO,
  PRECIO_PISO_SPC,
  resolvePrecioExtra,
  type PreciosConfig,
} from "@/data/precios-extras";
import { modeloPedidoDeUnidad } from "@/lib/casa/configuracion";
import type { Parametros } from "./parametros";

/** Extras del admin (upgrades) que tienen precio de lista. */
const PRECIO_DE_UPGRADE: Record<string, string> = {
  "piso-spc": PRECIO_PISO_SPC,
  "paneles-premium": PRECIO_FACHADA,
  "inodoro-inteligente": PRECIO_INODORO,
  "cocina-ampliada": PRECIO_COCINA_AMPLIADA,
};

export type PrecioLista = {
  /** Base del modelo, USD con IVA; null si el modelo no tiene precio. */
  base: number | null;
  /** true si la base sale del parámetro del modelo (si no, del configurador). */
  baseDeParametro: boolean;
  extras: { nombre: string; precio: number }[];
  total: number | null;
};

/** Precio de lista de una casa: base del modelo (parámetro; si no, la del
 * configurador por m²) + los extras con precio de lista (los mismos que el
 * configurador: Sanity o el fallback del código), sin contar dos veces el
 * mismo extra elegido por material y por upgrade. USD con IVA. */
export function precioListaCasa(
  casa: { modelo: string | null; materiales: MaterialesSeleccion; upgrades: string[] },
  parametros: Pick<Parametros, "precioBaseModelos">,
  precios?: PreciosConfig | null,
): PrecioLista {
  const deParametro = casa.modelo ? parametros.precioBaseModelos[casa.modelo] : undefined;
  const clave = modeloPedidoDeUnidad(casa.modelo);
  const m = clave ? MOVARA_MODELS.find((x) => x.key === clave) : null;
  const base = deParametro ?? (m ? m.superficie * (precios?.precioBaseM2 ?? 680) : null);

  const nombres = new Set<string>();
  for (const e of getExtrasElegidos(casa.materiales)) if (e.tipo === "precio" && e.priceName) nombres.add(e.priceName);
  for (const u of casa.upgrades) if (PRECIO_DE_UPGRADE[u]) nombres.add(PRECIO_DE_UPGRADE[u]);
  const extras = [...nombres].map((nombre) => ({ nombre, precio: resolvePrecioExtra(nombre, precios) }));

  return {
    base,
    baseDeParametro: deParametro !== undefined,
    extras,
    total: base === null ? null : base + extras.reduce((a, e) => a + e.precio, 0),
  };
}
