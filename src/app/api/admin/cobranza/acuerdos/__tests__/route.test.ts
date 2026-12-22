import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockGetAdminUser, mockFindUniqueUnidad, mockCreateAcuerdo, mockFindFirstAcuerdo, mockFindUniqueEnvio } = vi.hoisted(() => ({
  mockFindUniqueEnvio: vi.fn(),
  mockFindFirstAcuerdo: vi.fn(),
  mockGetAdminUser: vi.fn(),
  mockFindUniqueUnidad: vi.fn(),
  mockCreateAcuerdo: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    unidad: { findUnique: mockFindUniqueUnidad },
    envio: { findUnique: mockFindUniqueEnvio },
    acuerdoPago: { create: mockCreateAcuerdo, findFirst: mockFindFirstAcuerdo },
  },
}));
vi.mock("@/lib/admin/current-user", () => ({ getAdminUser: mockGetAdminUser }));

import { POST } from "../route";
import { NextRequest } from "next/server";

const SESSION = { id: "u1", nombre: "Admin", email: "admin@movara.com.ar", rol: "admin" };

function makeRequest(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/admin/cobranza/acuerdos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const VALID_BODY = {
  tipo: "cobro",
  unidadId: "u1",
  contraparte: "Juan García",
  concepto: "anticipo",
  moneda: "USD",
  totalAcordado: 50000,
  cuotas: [{ descripcion: "Pago único", importe: 50000, vencimiento: null }],
};

describe("POST /api/admin/cobranza/acuerdos", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAdminUser.mockResolvedValue(SESSION);
    mockFindUniqueUnidad.mockResolvedValue({ id: "u1" });
    mockCreateAcuerdo.mockResolvedValue({ id: "a1" });
    mockFindFirstAcuerdo.mockResolvedValue(null);
  });

  it("409 si la unidad ya tiene un plan de pago (cobro) — un solo plan por unidad", async () => {
    mockFindFirstAcuerdo.mockResolvedValueOnce({ id: "a-existente" });
    const res = await POST(makeRequest(VALID_BODY));
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.error).toMatch(/ya tiene un plan de pago/);
    expect(json.acuerdoId).toBe("a-existente");
    expect(mockFindFirstAcuerdo).toHaveBeenCalledWith(
      expect.objectContaining({ where: { unidadId: "u1", tipo: "cobro" } })
    );
    expect(mockCreateAcuerdo).not.toHaveBeenCalled();
  });

  it("los pagos a proveedores pueden ser varios por unidad (no chequea plan existente)", async () => {
    mockFindFirstAcuerdo.mockResolvedValue({ id: "a-existente" });
    const res = await POST(makeRequest({ ...VALID_BODY, tipo: "pago", concepto: "flete", contraparte: "Naviera" }));
    expect(res.status).toBe(201);
    expect(mockFindFirstAcuerdo).not.toHaveBeenCalled();
  });

  it("acepta 'venta' como concepto del plan de pago de cobranza", async () => {
    const res = await POST(makeRequest({ ...VALID_BODY, concepto: "venta" }));
    expect(res.status).toBe(201);
  });

  it("401 sin sesión", async () => {
    mockGetAdminUser.mockResolvedValueOnce(null);
    const res = await POST(makeRequest(VALID_BODY));
    expect(res.status).toBe(401);
  });

  it("400 con body no-JSON", async () => {
    const req = new NextRequest("http://localhost/api/admin/cobranza/acuerdos", {
      method: "POST",
      body: "no-es-json",
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("400 cuando la validación de Zod falla (falta contraparte)", async () => {
    const res = await POST(makeRequest({ ...VALID_BODY, contraparte: "" }));
    expect(res.status).toBe(400);
  });

  it("400 cuando el concepto no corresponde al tipo (pago con concepto 'venta')", async () => {
    const res = await POST(
      makeRequest({ ...VALID_BODY, tipo: "pago", concepto: "venta", cuotas: VALID_BODY.cuotas })
    );
    expect(res.status).toBe(400);
  });

  it("400 cuando el concepto no corresponde al tipo (cobro con concepto 'fabrica')", async () => {
    const res = await POST(makeRequest({ ...VALID_BODY, concepto: "fabrica" }));
    expect(res.status).toBe(400);
  });

  it.each(["anticipo", "cuota", "saldo", "otro"])("acepta el concepto de cobro '%s'", async (concepto) => {
    const res = await POST(makeRequest({ ...VALID_BODY, concepto }));
    expect(res.status).toBe(201);
  });

  it("acepta el nuevo concepto de pago 'seguro'", async () => {
    const res = await POST(makeRequest({ ...VALID_BODY, tipo: "pago", concepto: "seguro", contraparte: "Aseguradora" }));
    expect(res.status).toBe(201);
  });

  it("400 cuando la suma de cuotas no coincide con el total acordado", async () => {
    const res = await POST(
      makeRequest({ ...VALID_BODY, cuotas: [{ descripcion: "Cuota 1", importe: 100, vencimiento: null }] })
    );
    expect(res.status).toBe(400);
  });

  it("404 si la unidad no existe", async () => {
    mockFindUniqueUnidad.mockResolvedValueOnce(null);
    const res = await POST(makeRequest(VALID_BODY));
    expect(res.status).toBe(404);
  });

  it("201 y crea el acuerdo con sus cuotas anidadas, registradoPor desde la sesión", async () => {
    const res = await POST(makeRequest(VALID_BODY));
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json).toEqual({ ok: true, id: "a1" });
    expect(mockCreateAcuerdo).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tipo: "cobro",
          unidadId: "u1",
          registradoPor: "admin@movara.com.ar",
          cuotas: { create: [{ descripcion: "Pago único", importe: 50000, vencimiento: null }] },
        }),
      })
    );
  });

  it("acepta múltiples cuotas cuya suma coincide con el total acordado", async () => {
    const res = await POST(
      makeRequest({
        ...VALID_BODY,
        cuotas: [
          { descripcion: "Anticipo 30%", importe: 15000, vencimiento: "2026-01-01" },
          { descripcion: "Saldo 70%", importe: 35000, vencimiento: "2026-02-01" },
        ],
      })
    );
    expect(res.status).toBe(201);
  });

  describe("plan de pago de un envío (la PI de fábrica que cubre varias casas)", () => {
    const PLAN_ENVIO = {
      tipo: "pago",
      envioId: "env2",
      contraparte: "Heshi",
      concepto: "fabrica",
      moneda: "USD",
      totalAcordado: 15200,
      cuotas: [
        { descripcion: "Depósito 30%", importe: 4560, vencimiento: null },
        { descripcion: "Saldo 70%", importe: 10640, vencimiento: "2026-12-22" },
      ],
    };
    it("crea el plan con envioId y sin unidad", async () => {
      mockFindUniqueEnvio.mockResolvedValueOnce({ id: "env2" });
      const res = await POST(makeRequest(PLAN_ENVIO));
      expect(res.status).toBe(201);
      expect(mockCreateAcuerdo.mock.calls[0][0].data).toMatchObject({ envioId: "env2", unidadId: null, totalAcordado: 15200 });
      expect(mockFindUniqueUnidad).not.toHaveBeenCalled();
    });
    it("404 si el envío no existe; 400 si es de cobro, o trae unidad y envío, o ninguno", async () => {
      mockFindUniqueEnvio.mockResolvedValueOnce(null);
      expect((await POST(makeRequest(PLAN_ENVIO))).status).toBe(404);
      const cobro = await POST(makeRequest({ ...PLAN_ENVIO, tipo: "cobro", concepto: "venta" }));
      expect(await cobro.json()).toEqual({ error: "Un plan de un envío solo puede ser de pago a un proveedor" });
      expect((await POST(makeRequest({ ...PLAN_ENVIO, unidadId: "u1" }))).status).toBe(400);
      const ninguno = { ...PLAN_ENVIO } as Record<string, unknown>;
      delete ninguno.envioId;
      expect((await POST(makeRequest(ninguno))).status).toBe(400);
      expect(mockCreateAcuerdo).not.toHaveBeenCalled();
    });
  });
});
