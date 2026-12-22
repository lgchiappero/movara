import { describe, it, expect } from "vitest";
import { fichaSchema, leerFicha, textoCapa, textoValor, type FichaEntrada as Ficha } from "../ficha";
import {
  codigoConfiguracion,
  configuracionDeUnidad,
  derivadosUnidad,
  etiquetaEstadoComercial,
  leerMateriales,
  modeloPedidoDeUnidad,
  normalizarBusqueda,
  terminosBusqueda,
  ESTADOS_COMERCIALES,
  ETIQUETA_ESTADO_COMERCIAL,
  COLOR_ESTADO_COMERCIAL,
  puedeCambiarEstadoComercial,
} from "../configuracion";

const COMUN: Ficha = {
  modeloFabrica: { valor: "HS-09" },
  aislacion: { techo: { material: "PU", espesorMm: 75 }, paredes: { material: "Lana de roca", espesorMm: 75 }, tabiques: { material: "PU", espesorMm: 50 } },
  aberturas: { ventanas: [{ cantidad: 8, anchoMm: 930, altoMm: 930 }, { cantidad: 1, anchoMm: 700, altoMm: 500, ubicacion: "baño" }], detalleVentanas: "DVH con RPT y mosquitero" },
  equipamiento: { calefon: { valor: "Eléctrico instantáneo" }, palancasHidraulicas: 4, electrico: { valor: "220V 50Hz, Tipo I" } },
};
const F2056: Ficha = {
  ...COMUN,
  exterior: { colorPaneles: { valor: "Gris claro" }, colorMarcos: { valor: "Negro" }, revestimiento: "liso" },
  piso: { tipo: { valor: "SPC 4 mm" }, color: { valor: "Madera tono medio", codigo: "8915" } },
  cocina: { forma: "L", colorMuebles: { valor: "Gris claro", aConfirmar: true }, colorMesada: { valor: "Oscura", aConfirmar: true } },
  bano: { puerta: { valor: "Vidriada con marco negro" }, inodoro: "estandar" },
};
const F2357: Ficha = {
  ...COMUN,
  exterior: { colorPaneles: { valor: "Blanco" }, colorMarcos: { valor: "Negro" } },
  piso: { tipo: { valor: "SPC 4 mm" }, color: { valor: "Madera clara", codigo: "8912" } },
  cocina: { forma: "L", colorMuebles: { valor: "Beige", aConfirmar: true }, colorMesada: { valor: "Clara", aConfirmar: true } },
};
const conf = (ficha: Ficha, materiales = {}, upgrades: string[] = []) => ({ ficha, materiales, upgrades });
const base = { numeroUnidad: "MOV-UNIDAD-2026-010", numeroFabrica: "2357", color: "Blanco con marco negro", modelo: "Flex 38", estadoComercial: "disponible", notas: null };

describe("ficha", () => {
  it("valida una ficha completa; recorta textos y vacíos quedan en null", () => {
    const r = fichaSchema.parse({ ...F2056, notas: "  ", modeloFabrica: { valor: " HS-09 ", codigo: "" } });
    expect(r.modeloFabrica).toEqual({ valor: "HS-09", codigo: null });
    expect(r.notas).toBeNull();
  });
  it("rechaza campos desconocidos y valores fuera de rango", () => {
    expect(fichaSchema.safeParse({ colorRaro: "x" }).success).toBe(false);
    expect(fichaSchema.safeParse({ cocina: { forma: "O" } }).success).toBe(false);
    expect(fichaSchema.safeParse({ bano: { amoblamiento: 5 } }).success).toBe(false);
    expect(fichaSchema.safeParse({ aberturas: { ventanas: [{ cantidad: 0, anchoMm: 1, altoMm: 1 }] } }).success).toBe(false);
  });
  it("leerFicha nunca rompe: algo inválido o vacío da una ficha vacía", () => {
    expect(leerFicha(null)).toEqual({});
    expect(leerFicha({ raro: 1 })).toEqual({});
    expect(leerFicha(F2357).piso?.color?.codigo).toBe("8912");
  });
  it("textoValor y textoCapa", () => {
    expect(textoValor({ valor: "Madera clara", codigo: "8912" })).toBe("Madera clara (cód. 8912)");
    expect(textoValor({ valor: "Oscura", aConfirmar: true })).toBe("Oscura · a confirmar");
    expect(textoValor({ codigo: "8912" })).toBe("cód. 8912");
    expect(textoValor({})).toBeNull();
    expect(textoValor(undefined)).toBeNull();
    expect(textoCapa({ material: "PU", espesorMm: 75 })).toBe("PU 75 mm");
    expect(textoCapa({ espesorMm: 50 })).toBe("50 mm");
    expect(textoCapa({})).toBeNull();
    expect(textoCapa(undefined)).toBeNull();
  });
});

describe("código de configuración", () => {
  it("2056 y 2357 (los ejemplos)", () => {
    expect(codigoConfiguracion("Flex 38", conf(F2056))).toBe("F38-GRI-NEG-SPC8915-L");
    expect(codigoConfiguracion("Flex 38", conf(F2357))).toBe("F38-BLA-NEG-SPC8912-L");
  });
  it("toma del catálogo lo que la ficha no tiene, y suma los extras", () => {
    const c = conf({ cocina: { forma: "lineal" }, extras: { galeria: true, balcon: "frontal", dosAguas: true } }, { exterior: "gris-oscuro", piso: "spc-8917" }, ["paneles-premium", "muro-vidrio"]);
    expect(codigoConfiguracion("Flex 77", c)).toBe("F77-GRI-SPC8917-LIN-LAB-GAL-BAL-VID-2AG");
    expect(codigoConfiguracion("Flex 18", conf({ exterior: { revestimiento: "panel_labrado" } }, {}, ["galeria-sobretecho"]))).toBe("F18-LAB-GAL");
  });
  it("piso que no es SPC: por código o por nombre; sin modelo: F?", () => {
    expect(codigoConfiguracion(null, conf({ piso: { color: { codigo: "123" } } }))).toBe("F?-P123");
    expect(codigoConfiguracion("Flex 38", conf({}, { piso: "nogal-oscuro" }))).toBe("F38-NOG");
    expect(codigoConfiguracion("Flex 38", conf({ exterior: { colorPaneles: { valor: "de con" } } }))).toBe("F38");
  });
});

describe("búsqueda", () => {
  it("normaliza: minúsculas, sin tildes, espacios simples", () => {
    expect(normalizarBusqueda("  Bañera  Galería ")).toBe("banera galeria");
    expect(terminosBusqueda(" Blanco 8912 ")).toEqual(["blanco", "8912"]);
    expect(terminosBusqueda(null)).toEqual([]);
    expect(terminosBusqueda("a b c d e f g h i j")).toHaveLength(8);
  });
  it("el texto de la 2357 tiene color, código de piso, cocina, aislación, extras y estado", () => {
    const { codigoConfiguracion: codigo, textoBusqueda: t } = derivadosUnidad(base, conf(F2357, { exterior: "blanco-negro" }, ["sobretecho"]));
    expect(codigo).toBe("F38-BLA-NEG-SPC8912-L");
    for (const palabra of ["blanco", "8912", "cocina en l", "beige", "lana de roca 75 mm", "hs-09", "disponible", "f38-bla-neg-spc8912-l", "blanco con negro", "sobretecho", "4 palancas hidraulicas", "8 ventanas 930x930"]) {
      expect(t).toContain(palabra);
    }
    expect(t).not.toMatch(/[áéíóúñ]/);
  });
  it("incluye la configuración libre vieja y todas las opciones de la ficha", () => {
    const f: Ficha = {
      exterior: { revestimiento: "panel_labrado" },
      interior: { cielorraso: { valor: "PVC" }, paredes: { valor: "Paneles" } },
      cocina: { bacha: { valor: "Inox" }, alacena: true },
      bano: { amoblamiento: 2, inodoro: "inteligente", banera: true },
      aberturas: { puertaEntrada: { valor: "Doble 1800x2300" }, colorCarpinteria: { valor: "Negro" } },
      aislacion: { piso: { material: "Fibrocemento", espesorMm: 18 } },
      extras: { balcon: "lateral", balconSobretecho: true, galeria: true, dosAguas: true, paredVidrio: true, otros: "Deck" },
      notas: "Showroom",
    };
    const { textoBusqueda: t } = derivadosUnidad({ ...base, estadoComercial: "vendida", notas: "nota" }, { ...conf(f), configuracionLibre: undefined } as never);
    for (const palabra of ["panel labrado", "pvc", "inox", "alacena", "amoblamiento 2", "inodoro inteligente", "banera", "doble 1800x2300", "fibrocemento 18 mm", "balcon lateral", "galeria", "dos aguas", "pared de vidrio", "deck", "showroom", "vendida", "nota"]) {
      expect(t).toContain(palabra);
    }
    const viejo = derivadosUnidad({ ...base, configuracionLibre: { pisoSPC: "8912 (madera clara)", lista: ["x"], n: 3, nada: null } }, conf({}));
    expect(viejo.textoBusqueda).toContain("8912 (madera clara)");
  });
});

describe("modelo, materiales, estados y lectura de la base", () => {
  it("modelo de la unidad → clave del configurador", () => {
    expect(modeloPedidoDeUnidad("Flex 18")).toBe("10ft");
    expect(modeloPedidoDeUnidad("Flex 38")).toBe("20ft");
    expect(modeloPedidoDeUnidad("Flex 77")).toBe("40ft");
    expect(modeloPedidoDeUnidad("MOVARA 20")).toBeNull();
    expect(modeloPedidoDeUnidad(null)).toBeNull();
  });
  it("leerMateriales: solo strings o null", () => {
    expect(leerMateriales({ piso: "spc-8912", cocina: null, raro: 3 })).toEqual({ piso: "spc-8912", cocina: null });
    expect(leerMateriales(null)).toEqual({});
    expect(leerMateriales([1])).toEqual({});
    expect(configuracionDeUnidad({ materiales: null, upgrades: null, ficha: null })).toEqual({ materiales: {}, upgrades: [], ficha: {} });
  });
  it("estados comerciales", () => {
    expect(ESTADOS_COMERCIALES).toEqual(["disponible", "reservada", "vendida"]);
    for (const e of ESTADOS_COMERCIALES) expect(ETIQUETA_ESTADO_COMERCIAL[e] && COLOR_ESTADO_COMERCIAL[e]).toBeTruthy();
    expect(etiquetaEstadoComercial("reservada")).toBe("Reservada");
    expect(etiquetaEstadoComercial("raro")).toBe("raro");
  });
});

describe("puedeCambiarEstadoComercial", () => {
  it.each([
    // esAdmin, actual, nuevo, puede
    [false, "disponible", "reservada", true],
    [false, "reservada", "disponible", true],
    [false, "vendida", "vendida", true],
    [false, "disponible", "vendida", false],
    [false, "reservada", "vendida", false],
    [false, "vendida", "disponible", false],
    [false, "vendida", "reservada", false],
    [true, "reservada", "vendida", true],
    [true, "vendida", "disponible", true],
  ])("admin=%s: %s → %s = %s", (esAdmin, actual, nuevo, puede) => {
    expect(puedeCambiarEstadoComercial(esAdmin, actual, nuevo)).toBe(puede);
  });
});
