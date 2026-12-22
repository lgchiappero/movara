import { describe, it, expect } from "vitest";
import { aUSD, calcularEnvio, factorPrecioVenta, gananciaContra, porcentajes, type LineaCalculo } from "../calculo";
import { PARAMETROS_POR_DEFECTO, type Parametros } from "../parametros";

const linea = (id: string, tipo: LineaCalculo["tipo"], importeUSD: number, extra: Partial<LineaCalculo> = {}): LineaCalculo => ({
  id, tipo, importeUSD, recuperable: false, certeza: "real", asignacion: null, ...extra,
});
const a = (unidadId: string, importeUSD: number) => [{ unidadId, importeUSD }];
const porTipo = (r: { partes: { tipo: string; usd: number }[] }, tipo: string) => r.partes.filter((x) => x.tipo === tipo).reduce((s, x) => s + x.usd, 0);

describe("primera importación (Excel MOVARA_Liquidacion_Importacion, copia del 4/8)", () => {
  // Tasas del Excel (IVA 21 %, adicional 10,5 %) y tasa estadística en 0
  // para que coincida. Estimados del Excel: flete 8.000, seguro 60,
  // despacho+agencia+terminal+PEMA+servicios 3.210, DEFIBA 1.736, flete
  // interno 2.223 y SIM USD 5 por casa.
  const P: Parametros = {
    ...PARAMETROS_POR_DEFECTO,
    tasaEstadistica: 0,
    ivaImportacion: 0.21,
    ivaAdicional: 0.105,
    estimadosEnvio: { flete_maritimo: 8000, seguro: 60, despacho_honorarios: 3210, deposito_fiscal: 1736, flete_interno: 2223 },
    estimadosUnidad: { otros: 5 },
  };
  const unidades = [
    { id: "A", precioListaUSD: null, precioPactadoUSD: null },
    { id: "B", precioListaUSD: null, precioPactadoUSD: null },
  ];
  const lineas = [
    linea("fobA", "fob_mercaderia", 7150 + 500 + 1600 + 300 + 240, { asignacion: a("A", 9790) }),
    linea("fobB", "fob_mercaderia", 7200, { asignacion: a("B", 7200) }),
    linea("pu", "extras_fabrica", 400),
    linea("traslado", "flete_fabrica_puerto", 800),
  ];
  const r = calcularEnvio(unidades, lineas, P);
  const [A, B] = r.unidades;

  it("FOB y CIF iguales al Excel", () => {
    expect(A.fob).toBeCloseTo(10390, 2);
    expect(B.fob).toBeCloseTo(7800, 2);
    expect(r.totales.cif).toBeCloseTo(26250, 2);
  });

  it("costo NO recuperable por unidad igual al Excel (19.898,72 y 16.837,78)", () => {
    expect(A.noRecuperable).toBeCloseTo(19898.72, 1);
    expect(B.noRecuperable).toBeCloseTo(16837.78, 1);
    // Derechos 12,6 % del CIF según el FOB + SIM 5 (fila 37 del Excel).
    expect(porTipo(A, "derecho_importacion") + porTipo(A, "otros")).toBeCloseTo(1894.22, 1);
  });

  it("recuperable: el Excel aplica IVA adicional y percepciones solo sobre el CIF; acá van sobre CIF + derechos (diferencia explicada)", () => {
    const derechoA = porTipo(A, "derecho_importacion");
    const diferencia = derechoA * (0.105 + 0.06 + 0.0275);
    expect(A.recuperable).toBeCloseTo(6431.75 + diferencia, 1);
    expect(diferencia).toBeCloseTo(363.67, 1);
  });

  it("con IVA de venta e IIBB en 0, el precio objetivo es el del Excel (costo × 1,35)", () => {
    const sinImpuestos = calcularEnvio(unidades, lineas, { ...P, ivaVenta: 0, iibbVenta: 0 });
    expect(sinImpuestos.unidades[0].precioObjetivo).toBeCloseTo(26863.27, 1);
    expect(sinImpuestos.unidades[1].precioObjetivo).toBeCloseTo(22731.0, 1);
  });
});

describe("ENV-002 (PI Heshi 26103001 + cotización Gemmia CMI-0042 Rev. 1)", () => {
  const P = PARAMETROS_POR_DEFECTO;
  const TC = P.tipoCambioReferencia;
  const seguro = Math.max(60, 0.0045 * (15200 + 7700));
  const unidades = [
    { id: "2056", precioListaUSD: 26390, precioPactadoUSD: null },
    { id: "2357", precioListaUSD: 26390, precioPactadoUSD: 26000 },
  ];
  const iva = (id: string, base: number, certeza: LineaCalculo["certeza"] = "cotizado") =>
    linea(`iva-${id}`, "iva_servicios", base * 0.21, { recuperable: true, certeza });
  const lineas: LineaCalculo[] = [
    linea("fob2056", "fob_mercaderia", 7000, { asignacion: a("2056", 7000) }),
    linea("fob2357", "fob_mercaderia", 7000, { asignacion: a("2357", 7000) }),
    linea("traslado", "flete_fabrica_puerto", 800),
    linea("spc2056", "extras_fabrica", 200, { asignacion: a("2056", 200) }),
    linea("spc2357", "extras_fabrica", 200, { asignacion: a("2357", 200) }),
    linea("flete", "flete_maritimo", 7700, { certeza: "cotizado" }),
    linea("seguro", "seguro", seguro, { certeza: "cotizado" }),
    iva("seguro", seguro),
    linea("agencia", "agencia_maritima", 900, { certeza: "cotizado" }),
    iva("agencia", 900),
    linea("terminal", "terminal_puerto", 1400, { certeza: "cotizado" }),
    iva("terminal", 1400),
    linea("deposito", "deposito_fiscal", 1200, { certeza: "cotizado" }),
    iva("deposito", 1200),
    linea("honorarios", "despacho_honorarios", 580, { certeza: "cotizado" }),
    iva("honorarios", 580),
    linea("fleteInterno", "flete_interno", 2_800_000 / TC, { certeza: "cotizado" }),
    iva("fleteInterno", 2_800_000 / TC),
  ];
  const r = calcularEnvio(unidades, lineas, P);
  const [u2056, u2357] = r.unidades;

  it("FOB 7.600 por casa (15.200 en total) y CIF con flete y seguro cotizados", () => {
    expect(u2056.fob).toBeCloseTo(7600, 2);
    expect(u2357.fob).toBeCloseTo(7600, 2);
    expect(r.totales.fob).toBeCloseTo(15200, 2);
    expect(seguro).toBeCloseTo(103.05, 2);
    expect(r.totales.cif).toBeCloseTo(23003.05, 2);
  });

  it("no recuperable por casa, a mano: FOB + mitad de los servicios + tributos según el FOB + SIM", () => {
    const cif = 23003.05;
    const aMano =
      7600 + 7700 / 2 + seguro / 2 + (900 + 1400 + 1200 + 580) / 2 + 2_800_000 / TC / 2 + 5 + (0.126 * cif) / 2 + (0.03 * cif) / 2;
    expect(u2056.noRecuperable).toBeCloseTo(aMano, 2);
    // Flete interno ARS 2.800.000 al BNA venta oficial 1.645 (cierre 17/12/2026).
    expect(TC).toBe(1645);
    expect(u2056.noRecuperable).toBeCloseTo(16191.83, 1);
    expect(Math.abs(u2056.noRecuperable - 16200)).toBeLessThan(100);
  });

  it("los tributos son estimados (según el FOB) y lo demás cotizado o real", () => {
    expect(r.estimados).toEqual(expect.arrayContaining(["derecho_importacion", "tasa_estadistica", "iva_importacion", "iva_adicional", "percepcion_ganancias", "percepcion_iibb", "otros"]));
    expect(r.estimados).not.toContain("flete_maritimo");
    expect(r.estimados).not.toContain("despacho_honorarios");
    expect(u2056.porCerteza.real).toBeCloseTo(7600, 2);
    const pct = porcentajes(u2056.porCerteza);
    expect(pct.estimado + pct.cotizado + pct.real).toBeCloseTo(100, 6);
    expect(pct.estimado).toBeGreaterThan(0);
  });

  it("recuperable: IVA y percepciones de importación (base CIF + derecho + tasa) + IVA de servicios", () => {
    const base = 23003.05 * (1 + 0.126 + 0.03);
    const ivaServicios = (seguro + 900 + 1400 + 1200 + 580 + 2_800_000 / TC) * 0.21;
    expect(u2056.recuperable).toBeCloseTo((base * (0.105 + 0.1 + 0.06 + 0.0275) + ivaServicios) / 2, 2);
  });

  it("ganancia contra el precio de lista 26.390 ≈ USD 6.616; precio mínimo y objetivo con IVA 10,5 % e IIBB 4,5 %", () => {
    expect(u2056.conPrecioLista!.ganancia).toBeCloseTo((26390 * 0.955) / 1.105 - u2056.noRecuperable, 6);
    expect(u2056.conPrecioLista!.ganancia).toBeCloseTo(6615.8, 0);
    expect(Math.abs(u2056.conPrecioLista!.ganancia - 6600)).toBeLessThan(100);
    expect(u2056.precioMinimo).toBeCloseTo((u2056.noRecuperable * 1.105) / 0.955, 6);
    expect(u2056.precioObjetivo).toBeCloseTo((u2056.noRecuperable * 1.35 * 1.105) / 0.955, 6);
    expect(u2056.conPrecioPactado).toBeNull();
    expect(u2357.conPrecioPactado!.precio).toBe(26000);
  });

  it("instalación cargada a una casa la descuenta de su ganancia aunque al cliente se le cobre 0", () => {
    const conInstalacion = calcularEnvio(unidades, [...lineas, linea("inst", "instalacion", 1500, { asignacion: a("2357", 1500) })], P);
    expect(conInstalacion.unidades[1].noRecuperable - u2357.noRecuperable).toBeCloseTo(1500, 6);
    expect(conInstalacion.unidades[1].conPrecioLista!.ganancia).toBeCloseTo(u2357.conPrecioLista!.ganancia - 1500, 6);
    expect(conInstalacion.unidades[0].noRecuperable).toBeCloseTo(u2056.noRecuperable, 6);
  });
});

describe("estimados y casos borde", () => {
  it("sin líneas de servicios usa los estimados del envío (40HQ con 2 casas)", () => {
    const r = calcularEnvio(
      [{ id: "x", precioListaUSD: null, precioPactadoUSD: null }, { id: "y", precioListaUSD: null, precioPactadoUSD: null }],
      [linea("fob", "fob_mercaderia", 10000)],
      { ...PARAMETROS_POR_DEFECTO, estimadosUnidad: { otros: 5, instalacion: 800 } },
    );
    expect(r.estimados).toEqual(expect.arrayContaining(["flete_maritimo", "seguro", "despacho_honorarios", "deposito_fiscal", "flete_interno", "instalacion"]));
    expect(porTipo(r.unidades[0], "flete_maritimo")).toBeCloseTo(8750 / 2, 6);
    expect(porTipo(r.unidades[0], "instalacion")).toBe(800);
    expect(r.totales.cif).toBeCloseTo(10000 + 8750 + 60, 6);
    expect(porcentajes(r.unidades[0].porCerteza).real).toBeGreaterThan(0);
  });

  it("una línea de cualquier tipo del grupo despacho apaga el estimado del grupo; un tributo real reemplaza al estimado", () => {
    const r = calcularEnvio(
      [{ id: "x", precioListaUSD: null, precioPactadoUSD: null }],
      [linea("fob", "fob_mercaderia", 1000), linea("t", "terminal_puerto", 50), linea("d", "derecho_importacion", 99)],
      PARAMETROS_POR_DEFECTO,
    );
    expect(r.estimados).not.toContain("despacho_honorarios");
    expect(r.estimados).not.toContain("derecho_importacion");
    expect(porTipo(r.unidades[0], "derecho_importacion")).toBe(99);
  });

  it("tasa estadística cargada (real) reemplaza a la estimada; asignación a una casa que no es del envío se ignora", () => {
    const P = PARAMETROS_POR_DEFECTO;
    const u = [{ id: "x", precioListaUSD: null, precioPactadoUSD: null }];
    const r = calcularEnvio(u, [linea("fob", "fob_mercaderia", 10000), linea("te", "tasa_estadistica", 123, { certeza: "real" }), linea("ajena", "otros", 50, { asignacion: a("otra", 50) })], P);
    const [x] = r.unidades;
    expect(porTipo(x, "tasa_estadistica")).toBe(123);
    expect(x.partes.find((p) => p.tipo === "tasa_estadistica")!.certeza).toBe("real");
    // Base IVA = CIF (10.000 + estimados de flete y seguro) + derecho + la tasa real.
    const cif = 10000 + P.estimadosEnvio.flete_maritimo! + P.estimadosEnvio.seguro!;
    expect(porTipo(x, "iva_importacion")).toBeCloseTo(P.ivaImportacion * (cif + P.derechoImportacion * cif + 123), 6);
    expect(x.partes.some((p) => p.lineaId === "ajena")).toBe(false);
  });

  it("sin unidades: resultado vacío; sin FOB: los tributos en partes iguales", () => {
    expect(calcularEnvio([], [linea("f", "fob_mercaderia", 1)], PARAMETROS_POR_DEFECTO).unidades).toEqual([]);
    const r = calcularEnvio(
      [{ id: "x", precioListaUSD: null, precioPactadoUSD: null }, { id: "y", precioListaUSD: null, precioPactadoUSD: null }],
      [],
      { ...PARAMETROS_POR_DEFECTO, estimadosEnvio: {}, estimadosUnidad: {} },
    );
    expect(r.unidades[0].participacionFob).toBe(0.5);
    expect(r.unidades[0].noRecuperable).toBe(0);
    expect(porcentajes(r.unidades[0].porCerteza)).toEqual({ estimado: 0, cotizado: 0, real: 0 });
  });

  it("precio, ganancia y pesos a dólares", () => {
    expect(factorPrecioVenta({ ivaVenta: 0.105, iibbVenta: 0.045 })).toBeCloseTo(1.157068, 5);
    expect(gananciaContra(1000, 0, { ivaVenta: 0, iibbVenta: 0 })).toEqual({ precio: 1000, ganancia: 1000, margen: null });
    expect(aUSD(100, "USD", null, 1700)).toBe(100);
    expect(aUSD(170000, "ARS", 1700, 1)).toBe(100);
    expect(aUSD(174263, "ARS", null, 1742.63)).toBeCloseTo(100, 6);
    expect(aUSD(170000, "ARS", 0, 1700)).toBe(100);
  });
});
