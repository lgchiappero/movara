import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const m = vi.hoisted(() => ({ findUnique: vi.fn(), update: vi.fn(), guardar: vi.fn(), sesion: vi.fn() }));
vi.mock("@/lib/admin/current-user", () => ({ getAdminUser: m.sesion }));
vi.mock("@/lib/db", () => {
  const tx = { unidad: { findUnique: m.findUnique, update: m.update } };
  return { db: { $transaction: async (fn: (t: typeof tx) => unknown) => fn(tx) } };
});
vi.mock("@/lib/casa/derivados-db", () => ({ guardarDerivadosUnidad: m.guardar }));

import { PATCH } from "../route";

const ctx = { params: Promise.resolve({ id: "u1" }) };
const req = (body: unknown) => new NextRequest("http://x/api/admin/unidades/u1/ficha", { method: "PATCH", body: JSON.stringify(body) });
const ADMIN = { id: "a1", nombre: "Admin", email: "a@x.com", rol: "admin" };
const VENDEDOR = { id: "v1", nombre: "Vera", email: "v@x.com", rol: "vendedor" };
const BODY = { materiales: { piso: "spc-8912" }, upgrades: [], ficha: { piso: { color: { valor: "Madera clara", codigo: "8912" } } }, estadoComercial: "disponible" };

describe("PATCH /api/admin/unidades/[id]/ficha", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    m.findUnique.mockResolvedValue({ id: "u1", estadoComercial: "disponible" });
    m.sesion.mockResolvedValue(ADMIN);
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

  it("sin sesión: 401 y no toca la base", async () => {
    m.sesion.mockResolvedValueOnce(null);
    expect((await PATCH(req(BODY), ctx)).status).toBe(401);
    expect(m.findUnique).not.toHaveBeenCalled();
  });

  describe("estado comercial con usuario vendedor (validado en la API)", () => {
    beforeEach(() => m.sesion.mockResolvedValue(VENDEDOR));
    const conEstado = (actual: string, nuevo: string) => {
      m.findUnique.mockResolvedValueOnce({ id: "u1", estadoComercial: actual });
      return PATCH(req({ ...BODY, estadoComercial: nuevo }), ctx);
    };

    it("puede reservarla, liberar la reserva y editar la ficha de una vendida sin cambiarle el estado", async () => {
      expect((await conEstado("disponible", "reservada")).status).toBe(200);
      expect((await conEstado("reservada", "disponible")).status).toBe(200);
      expect((await conEstado("vendida", "vendida")).status).toBe(200);
      expect(m.update).toHaveBeenCalledTimes(3);
    });

    it("no puede marcarla vendida ni sacarla de vendida: 403 y no guarda nada", async () => {
      for (const [actual, nuevo] of [["disponible", "vendida"], ["reservada", "vendida"], ["vendida", "disponible"], ["vendida", "reservada"]]) {
        const res = await conEstado(actual, nuevo);
        expect(res.status).toBe(403);
        expect(await res.json()).toEqual({ error: 'Solo un administrador puede marcar una unidad como "vendida" o sacarla de vendida' });
      }
      expect(m.update).not.toHaveBeenCalled();
      expect(m.guardar).not.toHaveBeenCalled();
    });
  });

  it("el administrador sí: la marca vendida y la vuelve a disponible", async () => {
    m.findUnique.mockResolvedValueOnce({ id: "u1", estadoComercial: "reservada" });
    expect((await PATCH(req({ ...BODY, estadoComercial: "vendida" }), ctx)).status).toBe(200);
    m.findUnique.mockResolvedValueOnce({ id: "u1", estadoComercial: "vendida" });
    expect((await PATCH(req({ ...BODY, estadoComercial: "disponible" }), ctx)).status).toBe(200);
    expect(m.update).toHaveBeenCalledTimes(2);
  });
});
