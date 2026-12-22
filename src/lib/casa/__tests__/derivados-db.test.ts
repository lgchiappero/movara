import { describe, it, expect, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { completarDerivadosPendientes, guardarDerivadosUnidad } from "../derivados-db";

const fila = (id: string, extra = {}) => ({
  id, numeroUnidad: `MOV-${id}`, numeroFabrica: "2357", color: "Blanco con marco negro", modelo: "Flex 38",
  estadoComercial: "disponible", notas: null, configuracion: { pisoSPC: "8912 (madera clara)" },
  materiales: { piso: "spc-8912" }, upgrades: [], ficha: { cocina: { forma: "L" } }, ...extra,
});

function tx(filas: ReturnType<typeof fila>[]) {
  const update = vi.fn(async () => ({}));
  const findUnique = vi.fn(async ({ where }: { where: { id: string } }) => filas.find((f) => f.id === where.id) ?? null);
  const findMany = vi.fn(async () => filas);
  return { cliente: { unidad: { update, findUnique, findMany } } as unknown as Prisma.TransactionClient, update, findMany };
}

describe("derivados en la base", () => {
  it("guardarDerivadosUnidad calcula código y búsqueda (con la configuración libre vieja) y los guarda", async () => {
    const t = tx([fila("u1")]);
    const d = await guardarDerivadosUnidad(t.cliente, "u1");
    expect(d?.codigoConfiguracion).toBe("F38-BLA-SPC8912-L");
    expect(d?.textoBusqueda).toContain("8912 (madera clara)");
    expect(t.update).toHaveBeenCalledWith({ where: { id: "u1" }, data: d });
  });
  it("unidad inexistente: null y no guarda nada", async () => {
    const t = tx([]);
    expect(await guardarDerivadosUnidad(t.cliente, "x")).toBeNull();
    expect(t.update).not.toHaveBeenCalled();
  });
  it("completarDerivadosPendientes: solo las que no tienen texto de búsqueda", async () => {
    const t = tx([fila("u1"), fila("u2", { modelo: null })]);
    expect(await completarDerivadosPendientes(t.cliente, 50)).toBe(2);
    expect(t.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { textoBusqueda: "" }, take: 50 }));
    expect(t.update).toHaveBeenCalledTimes(2);
  });
});
