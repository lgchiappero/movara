import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const m = vi.hoisted(() => ({ findUnique: vi.fn(), update: vi.fn(), guardar: vi.fn() }));
vi.mock("@/lib/db", () => {
  const tx = { unidad: { findUnique: m.findUnique, update: m.update } };
  return { db: { $transaction: async (fn: (t: typeof tx) => unknown) => fn(tx) } };
});
vi.mock("@/lib/casa/derivados-db", () => ({ guardarDerivadosUnidad: m.guardar }));

import { PATCH } from "../route";

const ctx = { params: Promise.resolve({ id: "u1" }) };
const req = (body: unknown) => new NextRequest("http://x/api/admin/unidades/u1/ficha", { method: "PATCH", body: JSON.stringify(body) });
const BODY = { materiales: { piso: "spc-8912" }, upgrades: [], ficha: { piso: { color: { valor: "Madera clara", codigo: "8912" } } }, estadoComercial: "disponible" };

describe("PATCH /api/admin/unidades/[id]/ficha", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    m.findUnique.mockResolvedValue({ id: "u1" });
    m.guardar.mockResolvedValue({ codigoConfiguracion: "F38-SPC8912", textoBusqueda: "x" });
  });
  it("guarda ficha, materiales, extras y estado, y recalcula código y búsqueda", async () => {
    const res = await PATCH(req(BODY), ctx);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, codigoConfiguracion: "F38-SPC8912" });
    expect(m.update).toHaveBeenCalledWith({
      where: { id: "u1" },
      data: { materiales: { piso: "spc-8912" }, upgrades: [], ficha: { piso: { color: { valor: "Madera clara", codigo: "8912" } } }, estadoComercial: "disponible" },
    });
    expect(m.guardar).toHaveBeenCalledWith(expect.anything(), "u1");
  });
  it("400 si no valida; 404 si no existe; 500 si la base falla", async () => {
    expect((await PATCH(req({ ...BODY, estadoComercial: "x" }), ctx)).status).toBe(400);
    m.findUnique.mockResolvedValueOnce(null);
    expect((await PATCH(req(BODY), ctx)).status).toBe(404);
    expect(m.update).not.toHaveBeenCalled();
    m.update.mockRejectedValueOnce(new Error("db"));
    expect((await PATCH(req(BODY), ctx)).status).toBe(500);
  });
});
