import { describe, it, expect } from "vitest";
import { costoLogisticoPorUnidad, costoLogisticoTotal, formatearUsd } from "./costos-envio";
import { etiquetaEstadoEnvio, ESTADOS_ENVIO, estadoEnvioColors, estadoEnvioLabels } from "./constantes";

const vacio = { costoFlete: null, costoSeguro: null, costoAduana: null, costoOtrosInternacional: null };

describe("costo logístico del envío", () => {
  it("suma flete, seguro, despacho y otros (la PI no entra)", () => {
    const c = { costoFlete: 4200, costoSeguro: 150, costoAduana: 1800.5, costoOtrosInternacional: 300 };
    expect(costoLogisticoTotal(c)).toBe(6450.5);
    expect(costoLogisticoPorUnidad(c, 2)).toBe(3225.25);
  });
  it("con algunos costos vacíos suma los cargados", () => {
    expect(costoLogisticoTotal({ ...vacio, costoFlete: 3000 })).toBe(3000);
    expect(costoLogisticoPorUnidad({ ...vacio, costoFlete: 3000 }, 3)).toBe(1000);
  });
  it("sin costos o sin unidades: null", () => {
    expect(costoLogisticoTotal(vacio)).toBeNull();
    expect(costoLogisticoPorUnidad(vacio, 2)).toBeNull();
    expect(costoLogisticoPorUnidad({ ...vacio, costoFlete: 100 }, 0)).toBeNull();
    expect(costoLogisticoTotal({ ...vacio, costoFlete: Number.NaN })).toBeNull();
  });
  it("formatea en USD con formato argentino", () => {
    expect(formatearUsd(3225.25)).toBe("USD 3.225,25");
  });
});

describe("estados del envío", () => {
  it("cada estado tiene etiqueta y color; uno desconocido se muestra tal cual", () => {
    expect(ESTADOS_ENVIO).toEqual(["en_preparacion", "embarcado", "en_transito", "en_aduana", "recibido"]);
    for (const e of ESTADOS_ENVIO) {
      expect(estadoEnvioLabels[e]).toBeTruthy();
      expect(estadoEnvioColors[e]).toBeTruthy();
    }
    expect(etiquetaEstadoEnvio("en_preparacion")).toBe("En preparación");
    expect(etiquetaEstadoEnvio("raro")).toBe("raro");
  });
});
