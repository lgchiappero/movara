import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { PARAMETROS_POR_DEFECTO } from "@/lib/costos/parametros";

const { mockGetAdminUser, mockFindUnique, mockUpsert } = vi.hoisted(() => ({
  mockGetAdminUser: vi.fn(),
  mockFindUnique: vi.fn(async () => null),
  mockUpsert: vi.fn(async () => ({})),
}));
vi.mock("@/lib/admin/current-user", () => ({ getAdminUser: mockGetAdminUser }));
vi.mock("@/lib/db", () => ({ db: { parametrosCostos: { findUnique: mockFindUnique, upsert: mockUpsert } } }));

import { GET, PATCH } from "../route";

const ADMIN = { id: "a1", nombre: "Admin", email: "admin@movara.com.ar", rol: "admin" };
const VENDEDOR = { id: "v1", nombre: "Vera", email: "vera@movara.com.ar", rol: "vendedor" };
const patch = (body: unknown) =>
  PATCH(new NextRequest("http://localhost/api/admin/costos/parametros", { method: "PATCH", body: typeof body === "string" ? body : JSON.stringify(body) }));

describe("/api/admin/costos/parametros", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAdminUser.mockResolvedValue(ADMIN);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("401 sin sesión; 403 vendedor (GET y PATCH), sin leer ni guardar nada", async () => {
    mockGetAdminUser.mockResolvedValueOnce(null);
    expect((await GET()).status).toBe(401);
    mockGetAdminUser.mockResolvedValue(VENDEDOR);
    const g = await GET();
    expect(g.status).toBe(403);
    expect(await g.json()).toEqual({ error: "Solo un administrador puede ver o cambiar los costos" });
    expect((await patch(PARAMETROS_POR_DEFECTO)).status).toBe(403);
    expect(mockFindUnique).not.toHaveBeenCalled();
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it("GET admin: los por defecto si no hay fila", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect((await res.json()).parametros).toEqual(PARAMETROS_POR_DEFECTO);
  });

  it("PATCH admin: guarda (upsert de la fila única) con quién lo cambió", async () => {
    const res = await patch({ ...PARAMETROS_POR_DEFECTO, margenObjetivo: 0.4 });
    expect(res.status).toBe(200);
    expect(mockUpsert).toHaveBeenCalledWith({
      where: { id: "unico" },
      create: expect.objectContaining({ id: "unico", margenObjetivo: 0.4, actualizadoPor: ADMIN.email }),
      update: expect.objectContaining({ margenObjetivo: 0.4, actualizadoPor: ADMIN.email }),
    });
    const llamadas = mockUpsert.mock.calls as unknown as { update: { tipoCambioFecha: Date | null } }[][];
    expect(llamadas[0][0].update.tipoCambioFecha).toEqual(new Date("2026-12-17T00:00:00.000Z"));
    await patch({ ...PARAMETROS_POR_DEFECTO, tipoCambioFecha: null });
    expect(llamadas[1][0].update.tipoCambioFecha).toBeNull();
  });

  it("PATCH: 400 con datos inválidos o JSON roto; 500 si la base falla", async () => {
    expect((await patch({ ...PARAMETROS_POR_DEFECTO, ivaVenta: 5 })).status).toBe(400);
    expect((await patch({ ...PARAMETROS_POR_DEFECTO, campoRaro: 1 })).status).toBe(400);
    expect((await patch("{no es json")).status).toBe(400);
    mockUpsert.mockRejectedValueOnce(new Error("db"));
    const res = await patch(PARAMETROS_POR_DEFECTO);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Error al guardar los parámetros" });
  });
});
