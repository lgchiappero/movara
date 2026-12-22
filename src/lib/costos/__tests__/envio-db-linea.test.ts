import { describe, it, expect, vi } from "vitest";
import { costosDelEnvio, lineaDesdeCosto, obtenerParametros } from "../envio-db";
import { datosLineaCosto } from "../linea-form";
import { PARAMETROS_POR_DEFECTO } from "../parametros";
import { costoLogisticaSchema } from "@/lib/validators/cobranza";

const TC = 1742.63;

function costo(over: Partial<Parameters<typeof lineaDesdeCosto>[0]> = {}): Parameters<typeof lineaDesdeCosto>[0] {
  return {
    id: "c1", tipo: "flete_maritimo", concepto: "flete", recuperable: false, certeza: "cotizado", moneda: "USD", importe: 7700,
    tipoCambio: null, importeUSD: null, prorrateado: false, prorrateos: [], ...over,
  };
}

describe("lineaDesdeCosto", () => {
  it("USD tal cual, sin asignación (se reparte según el tipo)", () => {
    expect(lineaDesdeCosto(costo(), PARAMETROS_POR_DEFECTO)).toEqual({
      id: "c1", tipo: "flete_maritimo", recuperable: false, certeza: "cotizado", importeUSD: 7700, asignacion: null,
    });
  });
  it("ARS con TC de referencia; prorrateos pasados a USD con el mismo factor", () => {
    const l = lineaDesdeCosto(
      costo({ moneda: "ARS", importe: 2_800_000, prorrateado: true, prorrateos: [{ unidadId: "u1", importe: 1_400_000 }, { unidadId: "u2", importe: 1_400_000 }] }),
      { tipoCambioReferencia: TC },
    );
    expect(l.importeUSD).toBeCloseTo(2_800_000 / TC, 6);
    expect(l.asignacion!.map((a) => a.importeUSD)).toEqual([expect.closeTo(1_400_000 / TC, 6), expect.closeTo(1_400_000 / TC, 6)]);
  });
  it("importeUSD guardado manda; tipo viejo sale del concepto; certeza desconocida = real; importe 0 no divide por cero", () => {
    expect(lineaDesdeCosto(costo({ importeUSD: 1000, moneda: "ARS", importe: 1_700_000 }), PARAMETROS_POR_DEFECTO).importeUSD).toBe(1000);
    const vieja = lineaDesdeCosto(costo({ tipo: null, concepto: "seguro", certeza: "raro" }), PARAMETROS_POR_DEFECTO);
    expect(vieja.tipo).toBe("seguro");
    expect(vieja.certeza).toBe("real");
    expect(lineaDesdeCosto(costo({ certeza: "estimado" }), PARAMETROS_POR_DEFECTO).certeza).toBe("estimado");
    const cero = lineaDesdeCosto(costo({ importe: 0, importeUSD: 0, prorrateado: true, prorrateos: [{ unidadId: "u1", importe: 0 }] }), PARAMETROS_POR_DEFECTO);
    expect(cero.asignacion).toEqual([{ unidadId: "u1", importeUSD: 0 }]);
  });
});

describe("obtenerParametros / costosDelEnvio", () => {
  it("sin fila: los por defecto; con fila: los guardados", async () => {
    const sin = { parametrosCostos: { findUnique: vi.fn(async () => null) } };
    expect(await obtenerParametros(sin as never)).toEqual(PARAMETROS_POR_DEFECTO);
    const con = { parametrosCostos: { findUnique: vi.fn(async () => ({ ...PARAMETROS_POR_DEFECTO, margenObjetivo: 0.4 })) } };
    expect((await obtenerParametros(con as never)).margenObjetivo).toBe(0.4);
  });

  it("envío inexistente: null", async () => {
    const db = { envio: { findUnique: vi.fn(async () => null) }, parametrosCostos: { findUnique: vi.fn(async () => null) } };
    expect(await costosDelEnvio(db as never, "x")).toBeNull();
  });

  it("calcula cada casa con su precio de lista (parámetro del modelo + extras) y el pactado", async () => {
    const db = {
      parametrosCostos: { findUnique: vi.fn(async () => null) },
      envio: {
        findUnique: vi.fn(async () => ({
          unidades: [
            { id: "u1", modelo: "Flex 38", materiales: null, upgrades: ["piso-spc"], ficha: null, precioCliente: 26390 },
            { id: "u2", modelo: "Otro", materiales: null, upgrades: null, ficha: null, precioCliente: null },
          ],
          costosLogistica: [
            costo({ id: "f1", tipo: "fob_mercaderia", certeza: "real", importe: 7000, prorrateado: true, prorrateos: [{ unidadId: "u1", importe: 7000 }] }),
            costo({ id: "f2", tipo: "fob_mercaderia", certeza: "real", importe: 7000, prorrateado: true, prorrateos: [{ unidadId: "u2", importe: 7000 }] }),
          ],
        })),
      },
    };
    const r = await costosDelEnvio(db as never, "e1");
    expect(r!.preciosLista.get("u1")!.base).toBe(26000);
    expect(r!.preciosLista.get("u1")!.total).toBeGreaterThan(26000);
    expect(r!.resultado.unidades).toHaveLength(2);
    expect(r!.resultado.unidades[0].fob).toBe(7000);
    expect(r!.resultado.unidades[0].conPrecioPactado!.precio).toBe(26390);
    expect(r!.resultado.unidades[1].conPrecioPactado).toBeNull();
    expect(r!.resultado.unidades[1].conPrecioLista).toBeNull();
  });
});

describe("datosLineaCosto", () => {
  const envio = { unidades: [{ id: "u1" }, { id: "u2" }], documentos: [{ id: "d1" }] };
  const base = (over: Record<string, unknown>) =>
    costoLogisticaSchema.parse({ moneda: "USD", importe: "900", fecha: "2026-12-21", estado: "no_aplica", ...over });

  it("IVA de servicios: recuperable por defecto; concepto desde el tipo; documento de origen", () => {
    const r = datosLineaCosto(base({ tipo: "iva_servicios", documentoId: "d1", certeza: "cotizado" }), envio, TC);
    expect(r).toMatchObject({ ok: true, value: { tipo: "iva_servicios", recuperable: true, certeza: "cotizado", documentoId: "d1", prorrateado: false, prorrateos: [], tipoCambio: null, importeUSD: 900 } });
  });
  it("asignado a una casa: 100% a esa casa; en partes iguales: mitad y mitad", () => {
    const a = datosLineaCosto(base({ tipo: "instalacion", asignarA: "u2" }), envio, TC);
    expect(a.ok && a.value.prorrateos).toEqual([{ unidadId: "u2", importe: 900 }]);
    expect(a.ok && a.value.recuperable).toBe(false);
    const p = datosLineaCosto(base({ tipo: "flete_fabrica_puerto", prorratear: "true" }), envio, TC);
    expect(p.ok && p.value.prorrateos).toEqual([{ unidadId: "u1", importe: 450 }, { unidadId: "u2", importe: 450 }]);
  });
  it("ARS: guarda su TC y el USD; sin TC usa la referencia; concepto viejo sin tipo", () => {
    const con = datosLineaCosto(base({ tipo: "flete_interno", moneda: "ARS", importe: "2800000", tipoCambio: "1400" }), envio, TC);
    expect(con.ok && con.value).toMatchObject({ tipoCambio: 1400, importeUSD: 2000 });
    const sin = datosLineaCosto(base({ concepto: "seguro", moneda: "ARS", importe: "1742.63" }), envio, TC);
    expect(sin.ok && sin.value).toMatchObject({ tipo: "seguro", concepto: "seguro", tipoCambio: null, importeUSD: 1 });
    const nada = datosLineaCosto({ ...base({}), concepto: undefined, tipo: undefined }, envio, TC);
    expect(nada.ok && nada.value.tipo).toBe("otros");
  });
  it("400: documento de otro envío, casa de otro envío, prorrateo sin casas", () => {
    expect(datosLineaCosto(base({ tipo: "otros", documentoId: "dX" }), envio, TC)).toMatchObject({ ok: false, status: 400, error: "El documento de origen no es de este envío" });
    expect(datosLineaCosto(base({ tipo: "otros", documentoId: "d1" }), { unidades: [] }, TC)).toMatchObject({ ok: false });
    expect(datosLineaCosto(base({ tipo: "otros", asignarA: "uX" }), envio, TC)).toMatchObject({ ok: false, error: "La unidad asignada no es de este envío" });
    expect(datosLineaCosto(base({ tipo: "otros", prorratear: "true" }), { unidades: [] }, TC)).toMatchObject({ ok: false, error: "El envío no tiene unidades para prorratear el costo" });
  });
});
