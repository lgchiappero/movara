import { describe, it, expect, vi, beforeEach } from "vitest";
import { Prisma } from "@prisma/client";

const { mockCreate, mockFindMany } = vi.hoisted(() => ({ mockCreate: vi.fn(), mockFindMany: vi.fn() }));
vi.mock("@/lib/db", () => {
  const tx = { envio: { create: mockCreate, findMany: mockFindMany } };
  return { db: { $transaction: async (fn: (t: typeof tx) => unknown) => fn(tx) } };
});

import { POST } from "../route";

const p2002 = () => new Prisma.PrismaClientKnownRequestError("único", { code: "P2002", clientVersion: "x" });

describe("POST /api/admin/envios", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockFindMany.mockResolvedValue([{ codigo: "ENV-001" }, { codigo: "ENV-002" }]);
  });

  it("crea un envío vacío con el próximo código correlativo y devuelve 201", async () => {
    mockCreate.mockResolvedValueOnce({ id: "env3", codigo: "ENV-003" });
    const res = await POST();
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true, id: "env3", codigo: "ENV-003" });
    expect(mockCreate).toHaveBeenCalledWith({ data: { codigo: "ENV-003" } });
  });

  it("si otra alta tomó el mismo código (P2002), reintenta una vez", async () => {
    mockCreate.mockRejectedValueOnce(p2002()).mockResolvedValueOnce({ id: "env4", codigo: "ENV-004" });
    mockFindMany.mockResolvedValueOnce([{ codigo: "ENV-002" }]).mockResolvedValueOnce([{ codigo: "ENV-003" }]);
    const res = await POST();
    expect(res.status).toBe(201);
    expect(mockCreate).toHaveBeenLastCalledWith({ data: { codigo: "ENV-004" } });
  });

  it("500 si la DB falla (o si el reintento también choca)", async () => {
    mockCreate.mockRejectedValueOnce(new Error("db down"));
    expect((await POST()).status).toBe(500);
    mockCreate.mockRejectedValueOnce(p2002()).mockRejectedValueOnce(p2002());
    expect((await POST()).status).toBe(500);
  });
});
