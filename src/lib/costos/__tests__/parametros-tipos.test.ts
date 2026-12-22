import { describe, it, expect } from "vitest";
import { PARAMETROS_POR_DEFECTO, leerParametros, parametrosSchema, ETIQUETA_PARAMETRO } from "../parametros";
import { TIPOS_COSTO, ETIQUETA_TIPO_COSTO, TIPOS_RECUPERABLES, conceptoDesdeTipo, esTipoCosto, tipoDesdeConcepto, CERTEZAS, ETIQUETA_CERTEZA } from "../tipos";
import { precioListaCasa } from "../precio-lista";

describe("parámetros", () => {
  it("valores por defecto pedidos", () => {
    expect(PARAMETROS_POR_DEFECTO).toMatchObject({
      ivaVenta: 0.105, ivaImportacion: 0.105, ivaAdicional: 0.1, percepcionGanancias: 0.06, percepcionIibb: 0.0275,
      iibbVenta: 0.045, tasaEstadistica: 0.03, margenObjetivo: 0.35, derechoImportacion: 0.126,
      precioBaseModelos: { "Flex 38": 26000 },
      estimadosEnvio: { flete_maritimo: 8750, seguro: 60, despacho_honorarios: 3210, deposito_fiscal: 1736, flete_interno: 2223 },
    });
    expect(PARAMETROS_POR_DEFECTO.aConfirmar).toEqual(["iibbVenta", "tasaEstadistica"]);
    expect(Object.keys(ETIQUETA_PARAMETRO)).toHaveLength(10);
  });
  it("leerParametros: completa lo que falta o no valida con los valores por defecto", () => {
    expect(leerParametros(null)).toEqual(PARAMETROS_POR_DEFECTO);
    const r = leerParametros({ ivaVenta: 0.21, estimadosEnvio: { raro: 1 }, precioBaseModelos: { "Flex 77": 50000 }, aConfirmar: ["x", 3] });
    expect(r.ivaVenta).toBe(0.21);
    expect(r.estimadosEnvio).toEqual(PARAMETROS_POR_DEFECTO.estimadosEnvio);
    expect(r.precioBaseModelos).toEqual({ "Flex 77": 50000 });
    expect(r.aConfirmar).toEqual(["x"]);
    expect(leerParametros({ ivaVenta: Number.NaN, estimadosUnidad: { otros: 9 }, precioBaseModelos: "x" }).estimadosUnidad).toEqual({ otros: 9 });
  });
  it("parametrosSchema valida rangos y campos", () => {
    expect(parametrosSchema.safeParse(PARAMETROS_POR_DEFECTO).success).toBe(true);
    expect(parametrosSchema.safeParse({ ...PARAMETROS_POR_DEFECTO, ivaVenta: 1.5 }).success).toBe(false);
    expect(parametrosSchema.safeParse({ ...PARAMETROS_POR_DEFECTO, iibbVenta: 1 }).success).toBe(false);
    expect(parametrosSchema.safeParse({ ...PARAMETROS_POR_DEFECTO, tipoCambioReferencia: 0 }).success).toBe(false);
    expect(parametrosSchema.safeParse({ ...PARAMETROS_POR_DEFECTO, extra: 1 }).success).toBe(false);
  });
});

describe("tipos de costo", () => {
  it("cada tipo tiene etiqueta; recuperables por defecto: IVA y percepciones", () => {
    for (const t of TIPOS_COSTO) expect(ETIQUETA_TIPO_COSTO[t]).toBeTruthy();
    expect(TIPOS_COSTO).toContain("instalacion");
    expect(TIPOS_RECUPERABLES).toEqual(["iva_importacion", "iva_adicional", "percepcion_ganancias", "percepcion_iibb", "iva_servicios"]);
    for (const c of CERTEZAS) expect(ETIQUETA_CERTEZA[c]).toBeTruthy();
    expect(esTipoCosto("seguro")).toBe(true);
    expect(esTipoCosto("raro")).toBe(false);
    expect(esTipoCosto(null)).toBe(false);
  });
  it("concepto viejo ↔ tipo", () => {
    expect(tipoDesdeConcepto("flete")).toBe("flete_maritimo");
    expect(tipoDesdeConcepto("vep")).toBe("derecho_importacion");
    expect(tipoDesdeConcepto("x")).toBe("otros");
    for (const [tipo, concepto] of [["flete_maritimo", "flete"], ["seguro", "seguro"], ["despacho_honorarios", "despachante"], ["terminal_puerto", "portuarios"], ["iva_importacion", "aduana"], ["fob_mercaderia", "otro"]] as const) {
      expect(conceptoDesdeTipo(tipo)).toBe(concepto);
    }
  });
});

describe("precio de lista", () => {
  const P = { precioBaseModelos: { "Flex 38": 26000 } };
  it("Flex 38 con piso SPC (por material y por extra, sin contarlo dos veces) = 26.390", () => {
    const r = precioListaCasa({ modelo: "Flex 38", materiales: { piso: "spc-8912" }, upgrades: ["piso-spc"] }, P);
    expect(r).toEqual({ base: 26000, baseDeParametro: true, extras: [{ nombre: "Piso SPC 4 mm", precio: 390 }], total: 26390 });
  });
  it("modelo sin parámetro: base del configurador por m²; extras del admin con precio; modelo desconocido: sin precio", () => {
    const r = precioListaCasa({ modelo: "Flex 18", materiales: {}, upgrades: ["paneles-premium", "banera"] }, P, { precioBaseM2: 700 });
    expect(r.base).toBe(18 * 700);
    expect(r.baseDeParametro).toBe(false);
    expect(r.extras).toEqual([{ nombre: "Panel metálico labrado", precio: 950 }]);
    expect(precioListaCasa({ modelo: "Flex 77", materiales: {}, upgrades: [] }, P).base).toBe(77 * 680);
    expect(precioListaCasa({ modelo: null, materiales: {}, upgrades: [] }, P)).toMatchObject({ base: null, total: null });
  });
});

describe("tipo de cambio de referencia: valor, fecha y fuente", () => {
  it("por defecto: BNA venta oficial 1.645 del 17/12/2026", async () => {
    const { PARAMETROS_POR_DEFECTO: d, textoTipoCambio } = await import("../parametros");
    expect(d).toMatchObject({ tipoCambioReferencia: 1645, tipoCambioFecha: "2026-12-17", tipoCambioFuente: "BNA venta oficial (cierre)" });
    expect(textoTipoCambio(d)).toBe("USD 1 = $ 1.645 · BNA venta oficial (cierre) · 17/12/2026");
    expect(textoTipoCambio({ tipoCambioReferencia: 1500.5, tipoCambioFecha: null, tipoCambioFuente: null })).toBe("USD 1 = $ 1.500,5 · sin fecha");
  });
  it("leer la fila: Date a medianoche UTC → YYYY-MM-DD; sin fecha o fuente guardadas quedan null (no se inventan)", async () => {
    const { leerParametros, PARAMETROS_POR_DEFECTO: d } = await import("../parametros");
    expect(leerParametros({ ...d, tipoCambioFecha: new Date("2026-12-17T00:00:00Z") }).tipoCambioFecha).toBe("2026-12-17");
    expect(leerParametros({ ...d, tipoCambioFecha: "2026-12-18T00:00:00.000Z" }).tipoCambioFecha).toBe("2026-12-18");
    const sin = leerParametros({ ivaVenta: 0.105, tipoCambioFecha: null, tipoCambioFuente: "" });
    expect(sin.tipoCambioFecha).toBeNull();
    expect(sin.tipoCambioFuente).toBeNull();
    expect(leerParametros({ tipoCambioFecha: new Date("x") }).tipoCambioFecha).toBeNull();
    expect(leerParametros(null).tipoCambioFecha).toBe("2026-12-17");
  });
  it("schema: fecha YYYY-MM-DD válida o null; fuente vacía = null", async () => {
    const { parametrosSchema, PARAMETROS_POR_DEFECTO: d } = await import("../parametros");
    expect(parametrosSchema.parse({ ...d, tipoCambioFuente: "  " }).tipoCambioFuente).toBeNull();
    expect(parametrosSchema.parse({ ...d, tipoCambioFecha: null }).tipoCambioFecha).toBeNull();
    expect(parametrosSchema.safeParse({ ...d, tipoCambioFecha: "17/12/2026" }).success).toBe(false);
    expect(parametrosSchema.safeParse({ ...d, tipoCambioFecha: "2026-13-45" }).success).toBe(false);
  });
});
