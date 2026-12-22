import { getStoredMaterialLabel, type MaterialesSeleccion } from "@/data/material-catalog";
import { getStoredUpgradeLabel, type ModeloKey } from "@/data/configurador-catalog";
import {
  ETIQUETA_BALCON,
  ETIQUETA_FORMA_COCINA,
  ETIQUETA_INODORO,
  ETIQUETA_REVESTIMIENTO,
  leerFicha,
  textoCapa,
  textoValor,
  type FichaEntrada,
} from "./ficha";

/** Configuración de una casa, igual para una unidad y para un pedido: las
 * claves del configurador (materiales, upgrades) más la ficha. */
export type ConfiguracionCasa = {
  materiales: MaterialesSeleccion;
  upgrades: string[];
  ficha: FichaEntrada;
};

export function leerMateriales(raw: unknown): MaterialesSeleccion {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw as Record<string, unknown>).filter(([, v]) => typeof v === "string" || v === null),
  ) as MaterialesSeleccion;
}

/* ---------- Modelo: la unidad dice "Flex 38", el pedido "20ft" ---------- */

const MODELO_UNIDAD_A_PEDIDO: Record<string, ModeloKey> = { "Flex 18": "10ft", "Flex 38": "20ft", "Flex 77": "40ft" };

export function modeloPedidoDeUnidad(modelo: string | null | undefined): ModeloKey | null {
  return (modelo && MODELO_UNIDAD_A_PEDIDO[modelo]) || null;
}

/* ---------- Código de configuración legible ---------- */

const sinTildes = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Primeras 3 letras de la primera palabra útil: "Gris claro" → "GRI". */
function abreviar(texto: string | null | undefined): string | null {
  const palabra = sinTildes(texto ?? "")
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .find((p) => p.length > 0 && !["CON", "DE", "Y", "EL", "LA"].includes(p));
  return palabra ? palabra.slice(0, 3) : null;
}

function codigoPiso(ficha: FichaEntrada, materiales: MaterialesSeleccion): string | null {
  const id = materiales.piso ?? "";
  const tipo = sinTildes(`${ficha.piso?.tipo?.valor ?? ""} ${id}`).toUpperCase();
  const codigo = ficha.piso?.color?.codigo ?? /(\d{3,})/.exec(id)?.[1] ?? null;
  if (tipo.includes("SPC")) return `SPC${codigo ?? ""}`;
  if (codigo) return `P${codigo}`;
  return abreviar(ficha.piso?.color?.valor ?? getStoredMaterialLabel("piso", materiales.piso ?? null));
}

/** Código legible, de lo general a lo particular: modelo, paneles, marcos,
 * piso, cocina y extras. Ej. "F38-GRI-NEG-SPC8915-L". Lo que falta se omite.
 * El color de paneles sale de la ficha, del catálogo o, si no, del color
 * cargado en la unidad. */
export function codigoConfiguracion(modelo: string | null | undefined, c: ConfiguracionCasa, colorUnidad?: string | null): string {
  const { ficha, materiales, upgrades } = c;
  const m = /(\d+)/.exec(modelo ?? "")?.[1];
  const partes: (string | null)[] = [
    m ? `F${m}` : "F?",
    abreviar(ficha.exterior?.colorPaneles?.valor ?? getStoredMaterialLabel("exterior", materiales.exterior ?? null) ?? colorUnidad),
    abreviar(ficha.exterior?.colorMarcos?.valor),
    codigoPiso(ficha, materiales),
    ficha.cocina?.forma === "lineal" ? "LIN" : (ficha.cocina?.forma ?? null),
    ficha.exterior?.revestimiento === "panel_labrado" || upgrades.includes("paneles-premium") ? "LAB" : null,
    ficha.extras?.galeria || upgrades.includes("galeria-sobretecho") ? "GAL" : null,
    ficha.extras?.balcon ? "BAL" : null,
    ficha.extras?.paredVidrio || upgrades.includes("muro-vidrio") ? "VID" : null,
    ficha.extras?.dosAguas ? "2AG" : null,
  ];
  return partes.filter(Boolean).join("-");
}

/* ---------- Texto de búsqueda ---------- */

/** Minúsculas y sin tildes: así "Bañera" y "banera" se encuentran igual. */
export function normalizarBusqueda(texto: string): string {
  return sinTildes(texto).toLowerCase().replace(/\s+/g, " ").trim();
}

/** Palabras de una búsqueda (todas tienen que aparecer). */
export function terminosBusqueda(q: string | null | undefined): string[] {
  return normalizarBusqueda(q ?? "")
    .split(" ")
    .filter((t) => t.length > 0)
    .slice(0, 8);
}

/** Todos los textos de una ficha, con sus códigos y opciones legibles. */
function textosFicha(f: FichaEntrada): string[] {
  const t: (string | null | undefined)[] = [
    textoValor(f.modeloFabrica),
    textoValor(f.exterior?.colorPaneles),
    textoValor(f.exterior?.colorMarcos),
    f.exterior?.revestimiento && ETIQUETA_REVESTIMIENTO[f.exterior.revestimiento],
    textoValor(f.piso?.tipo),
    textoValor(f.piso?.color),
    textoValor(f.interior?.cielorraso),
    textoValor(f.interior?.paredes),
    f.cocina?.forma && `cocina ${ETIQUETA_FORMA_COCINA[f.cocina.forma]}`,
    textoValor(f.cocina?.colorMuebles),
    textoValor(f.cocina?.colorMesada),
    textoValor(f.cocina?.bacha),
    f.cocina?.alacena ? "alacena" : null,
    f.bano?.amoblamiento ? `amoblamiento ${f.bano.amoblamiento}` : null,
    textoValor(f.bano?.puerta),
    f.bano?.inodoro && `inodoro ${ETIQUETA_INODORO[f.bano.inodoro]}`,
    f.bano?.banera ? "bañera" : null,
    ...(f.aberturas?.ventanas ?? []).map((v) => `${v.cantidad} ventanas ${v.anchoMm}x${v.altoMm}`),
    f.aberturas?.detalleVentanas,
    textoValor(f.aberturas?.puertaEntrada),
    textoValor(f.aberturas?.colorCarpinteria),
    textoCapa(f.aislacion?.techo),
    textoCapa(f.aislacion?.paredes),
    textoCapa(f.aislacion?.tabiques),
    textoCapa(f.aislacion?.piso),
    f.extras?.balcon && `balcón ${ETIQUETA_BALCON[f.extras.balcon]}`,
    f.extras?.balconSobretecho ? "sobretecho" : null,
    f.extras?.galeria ? "galería" : null,
    f.extras?.dosAguas ? "dos aguas" : null,
    f.extras?.paredVidrio ? "pared de vidrio" : null,
    f.extras?.otros,
    textoValor(f.equipamiento?.calefon),
    f.equipamiento?.palancasHidraulicas ? `${f.equipamiento.palancasHidraulicas} palancas hidráulicas` : null,
    textoValor(f.equipamiento?.electrico),
    f.notas,
  ];
  return t.filter((x): x is string => !!x);
}

/** Hojas de texto de un JSON libre (la `configuracion` vieja de la unidad). */
function textosLibres(raw: unknown, profundidad = 0): string[] {
  if (profundidad > 4 || raw == null) return [];
  if (typeof raw === "string" || typeof raw === "number") return [String(raw)];
  if (Array.isArray(raw)) return raw.flatMap((x) => textosLibres(x, profundidad + 1));
  if (typeof raw === "object") return Object.values(raw as Record<string, unknown>).flatMap((x) => textosLibres(x, profundidad + 1));
  return [];
}

export type DatosBusquedaUnidad = {
  numeroUnidad: string | null;
  numeroFabrica: string | null;
  color: string | null;
  modelo: string | null;
  estadoComercial: string;
  notas: string | null;
  configuracionLibre?: unknown;
};

export const ESTADOS_COMERCIALES = ["disponible", "reservada", "vendida"] as const;
export type EstadoComercial = (typeof ESTADOS_COMERCIALES)[number];
export const ETIQUETA_ESTADO_COMERCIAL: Record<EstadoComercial, string> = { disponible: "Disponible", reservada: "Reservada", vendida: "Vendida" };
export const COLOR_ESTADO_COMERCIAL: Record<EstadoComercial, string> = {
  disponible: "bg-green-100 text-green-700",
  reservada: "bg-yellow-100 text-yellow-700",
  vendida: "bg-stone-700 text-white",
};
export function etiquetaEstadoComercial(e: string): string {
  return ETIQUETA_ESTADO_COMERCIAL[e as EstadoComercial] ?? e;
}

/** ¿Este rol puede pasar la unidad del estado comercial `actual` a `nuevo`?
 * El vendedor puede reservarla (o liberar una reserva); marcarla vendida, o
 * sacarla de vendida, es solo del administrador. Dejarla igual siempre se puede. */
export function puedeCambiarEstadoComercial(esAdmin: boolean, actual: string, nuevo: string): boolean {
  if (esAdmin || actual === nuevo) return true;
  return actual !== "vendida" && nuevo !== "vendida";
}

export const SOLO_ADMIN_VENDIDA = 'Solo un administrador puede marcar una unidad como "vendida" o sacarla de vendida';

/** Campos derivados de una unidad que se guardan para listar y buscar. */
export function derivadosUnidad(u: DatosBusquedaUnidad, c: ConfiguracionCasa): { codigoConfiguracion: string; textoBusqueda: string } {
  const codigo = codigoConfiguracion(u.modelo, c, u.color);
  const materiales = Object.entries(c.materiales).flatMap(([k, v]) => (v ? [v, getStoredMaterialLabel(k, v)] : []));
  const textos = [
    u.numeroUnidad,
    u.numeroFabrica,
    u.color,
    u.modelo,
    codigo,
    etiquetaEstadoComercial(u.estadoComercial),
    ...materiales,
    ...c.upgrades.map(getStoredUpgradeLabel),
    ...textosFicha(c.ficha),
    ...textosLibres(u.configuracionLibre),
    u.notas,
  ];
  return { codigoConfiguracion: codigo, textoBusqueda: normalizarBusqueda(textos.filter(Boolean).join(" · ")).slice(0, 8000) };
}

/** Configuración de una unidad tal como está guardada en la base. */
export function configuracionDeUnidad(u: { materiales: unknown; upgrades: string[] | null; ficha: unknown }): ConfiguracionCasa {
  return { materiales: leerMateriales(u.materiales), upgrades: u.upgrades ?? [], ficha: leerFicha(u.ficha) };
}
