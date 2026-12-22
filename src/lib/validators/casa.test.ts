import { describe, it, expect } from "vitest";
import { fichaPedidoSchema, fichaUnidadSchema, pedidoDesdeUnidadSchema } from "./casa";

const VALIDO = { materiales: { piso: "spc-8912", exterior: "", cocina: null }, upgrades: ["piso-spc"], ficha: { cocina: { forma: "L" } }, estadoComercial: "reservada" };

describe("validadores de la ficha", () => {
  it("ficha de unidad: materiales vacíos van en null; estado y extras válidos", () => {
    const r = fichaUnidadSchema.parse(VALIDO);
    expect(r.materiales).toEqual({ piso: "spc-8912", exterior: null, cocina: null });
    expect(r.estadoComercial).toBe("reservada");
  });
  it("rechaza estado, extra o clave de material desconocidos y campos de más", () => {
    expect(fichaUnidadSchema.safeParse({ ...VALIDO, estadoComercial: "regalada" }).success).toBe(false);
    expect(fichaUnidadSchema.safeParse({ ...VALIDO, upgrades: ["jacuzzi"] }).success).toBe(false);
    expect(fichaUnidadSchema.safeParse({ ...VALIDO, materiales: { "piso; drop": "x" } }).success).toBe(false);
    expect(fichaUnidadSchema.safeParse({ ...VALIDO, precio: 1 }).success).toBe(false);
  });
  it("ficha de pedido y pedido desde unidad", () => {
    expect(fichaPedidoSchema.safeParse({ ficha: {} }).success).toBe(true);
    expect(fichaPedidoSchema.safeParse({ ficha: {}, materiales: {} }).success).toBe(false);
    expect(pedidoDesdeUnidadSchema.safeParse({ clienteId: "c1" }).success).toBe(true);
    expect(pedidoDesdeUnidadSchema.safeParse({ clienteId: "" }).success).toBe(false);
  });
});
