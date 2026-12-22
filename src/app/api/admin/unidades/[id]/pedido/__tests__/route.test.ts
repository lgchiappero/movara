import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const m = vi.hoisted(() => ({ unidad: vi.fn(), cliente: vi.fn(), create: vi.fn(), numero: vi.fn(), recalcular: vi.fn() }));
vi.mock("@/lib/db", () => {
  const tx = { configuracionPedido: { create: m.create } };
  return {
    db: {
      unidad: { findUnique: m.unidad },
      cliente: { findUnique: m.cliente },
      $transaction: async (fn: (t: typeof tx) => unknown) => fn(tx),
    },
  };
});
vi.mock("@/lib/pedido/numero-consulta", () => ({ generateNumeroConsulta: m.numero }));
vi.mock("@/lib/clientes/servicio", () => ({ recalcularEstadoCliente: m.recalcular }));

import { POST } from "../route";

const ctx = { params: Promise.resolve({ id: "u2357" }) };
const req = (body: unknown) => new NextRequest("http://x/api/admin/unidades/u2357/pedido", { method: "POST", body: JSON.stringify(body) });
const UNIDAD = {
  numeroUnidad: "MOV-UNIDAD-2026-010",
  numeroFabrica: "2357",
  modelo: "Flex 38",
  codigoConfiguracion: "F38-BLA-NEG-SPC8912-L",
  materiales: { piso: "spc-8912", exterior: "blanco-negro" },
  upgrades: ["piso-spc"],
  ficha: { cocina: { forma: "L" }, exterior: { colorMarcos: { valor: "Negro" } } },
};
const CLIENTE = { id: "c9", nombre: "Ana Pérez", email: "ana@example.com", telefono: "5493493111111", tipoCliente: "particular", razonSocial: null, nombreContacto: null, provincia: "Santa Fe", localidad: "Rafaela" };

describe("POST /api/admin/unidades/[id]/pedido", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    m.unidad.mockResolvedValue(UNIDAD);
    m.cliente.mockResolvedValue(CLIENTE);
    m.numero.mockResolvedValue("MOV-CONSULTA-2026-050");
    m.create.mockResolvedValue({ id: "p50", numeroConsulta: "MOV-CONSULTA-2026-050" });
  });

  it("crea un pedido nuevo para el cliente con una copia de la configuración (la unidad no se toca)", async () => {
    const res = await POST(req({ clienteId: "c9" }), ctx);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true, id: "p50", numeroConsulta: "MOV-CONSULTA-2026-050" });
    expect(m.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        numeroConsulta: "MOV-CONSULTA-2026-050",
        clienteId: "c9",
        clienteNombre: "Ana Pérez",
        clienteEmail: "ana@example.com",
        clienteWhatsapp: "5493493111111",
        provincia: "Santa Fe",
        modelo: "20ft",
        materiales: UNIDAD.materiales,
        upgrades: ["piso-spc"],
        ficha: expect.objectContaining({ cocina: { forma: "L" } }),
        notasConfiguracion: "Configuración copiada de la unidad MOV-UNIDAD-2026-010 · Nº de fábrica 2357 · F38-BLA-NEG-SPC8912-L.",
      }),
    });
    expect(m.recalcular).toHaveBeenCalledWith(expect.anything(), "c9");
    // Es una copia: modificar el pedido creado no cambia la unidad.
    const data = m.create.mock.calls[0][0].data;
    expect(data.materiales).not.toBe(UNIDAD.materiales);
  });

  it("400 sin cliente; 404 si no existe la unidad o el cliente; 500 si falla", async () => {
    expect((await POST(req({}), ctx)).status).toBe(400);
    m.unidad.mockResolvedValueOnce(null);
    expect((await POST(req({ clienteId: "c9" }), ctx)).status).toBe(404);
    m.cliente.mockResolvedValueOnce(null);
    expect((await POST(req({ clienteId: "c9" }), ctx)).status).toBe(404);
    m.create.mockRejectedValueOnce(new Error("db"));
    expect((await POST(req({ clienteId: "c9" }), ctx)).status).toBe(500);
    expect(m.create).toHaveBeenCalledTimes(1);
  });

  it("unidad sin Nº de fábrica ni código: la nota usa lo que haya", async () => {
    m.unidad.mockResolvedValueOnce({ ...UNIDAD, numeroFabrica: null, codigoConfiguracion: null, modelo: "Otro" });
    await POST(req({ clienteId: "c9" }), ctx);
    expect(m.create.mock.calls[0][0].data).toMatchObject({ modelo: null, notasConfiguracion: "Configuración copiada de la unidad MOV-UNIDAD-2026-010." });
  });
});
