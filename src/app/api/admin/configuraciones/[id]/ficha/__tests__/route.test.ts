import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const m = vi.hoisted(() => ({ findUnique: vi.fn(), update: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { configuracionPedido: { findUnique: m.findUnique, update: m.update } } }));

import { PATCH } from "../route";

const ctx = { params: Promise.resolve({ id: "p1" }) };
const req = (body: unknown) => new NextRequest("http://x/api/admin/configuraciones/p1/ficha", { method: "PATCH", body: JSON.stringify(body) });

describe("PATCH /api/admin/configuraciones/[id]/ficha", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    m.findUnique.mockResolvedValue({ id: "p1" });
  });
  it("guarda solo la ficha del pedido", async () => {
    const res = await PATCH(req({ ficha: { cocina: { forma: "U" } } }), ctx);
    expect(res.status).toBe(200);
    expect(m.update).toHaveBeenCalledWith({ where: { id: "p1" }, data: { ficha: { cocina: { forma: "U" } } } });
  });
  it("400, 404 y 500", async () => {
    expect((await PATCH(req({ ficha: { cocina: { forma: "O" } } }), ctx)).status).toBe(400);
    m.findUnique.mockResolvedValueOnce(null);
    expect((await PATCH(req({ ficha: {} }), ctx)).status).toBe(404);
    m.update.mockRejectedValueOnce(new Error("db"));
    expect((await PATCH(req({ ficha: {} }), ctx)).status).toBe(500);
  });
});
