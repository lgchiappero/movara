import { describe, it, expect } from "vitest";
import { ETIQUETA_TIPO_DOCUMENTO, TIPOS_DOCUMENTO, esTipoDocumento, puedeVerDocumento, tiposDocumentoPermitidos } from "../tipos";

describe("tipos de documento y quién los ve", () => {
  it("cada tipo tiene etiqueta", () => {
    for (const t of TIPOS_DOCUMENTO) expect(ETIQUETA_TIPO_DOCUMENTO[t]).toBeTruthy();
    expect(esTipoDocumento("pi")).toBe(true);
    expect(esTipoDocumento("raro")).toBe(false);
    expect(esTipoDocumento(null)).toBe(false);
  });

  it("el administrador ve todo", () => {
    for (const t of [...TIPOS_DOCUMENTO, null]) {
      expect(puedeVerDocumento(true, "envio", { tipoDocumento: t, seccion: "04_produccion" })).toBe(true);
      expect(puedeVerDocumento(true, "unidad", { tipoDocumento: t, seccion: "03_pagos" })).toBe(true);
    }
  });

  it("vendedor, envío: solo fotos e inspecciones (PI, BL, despacho, factura, cotización y los viejos sin tipo, no)", () => {
    const ve = (t: string | null) => puedeVerDocumento(false, "envio", { tipoDocumento: t, seccion: "05_embarque" });
    expect(ve("fotos")).toBe(true);
    expect(ve("inspeccion")).toBe(true);
    for (const t of ["pi", "bl", "despacho", "factura", "cotizacion", "otro", null, "raro"]) expect(ve(t)).toBe(false);
  });

  it("vendedor, unidad: todo menos financieros y la carpeta 03 de pagos", () => {
    const ve = (t: string | null, seccion = "02_contrato") => puedeVerDocumento(false, "unidad", { tipoDocumento: t, seccion });
    expect(ve(null)).toBe(true);
    expect(ve("fotos", "07_entrega")).toBe(true);
    expect(ve("otro")).toBe(true);
    expect(ve("factura")).toBe(false);
    expect(ve("pi")).toBe(false);
    expect(ve(null, "03_pagos")).toBe(false);
    expect(ve("fotos", "03_pagos")).toBe(false);
  });

  it("tipos que puede elegir al subir", () => {
    expect(tiposDocumentoPermitidos(true, "envio")).toEqual([...TIPOS_DOCUMENTO]);
    expect(tiposDocumentoPermitidos(false, "envio")).toEqual(["fotos", "inspeccion"]);
    expect(tiposDocumentoPermitidos(false, "unidad")).toEqual(["fotos", "inspeccion", "otro"]);
  });
});
