import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("@/lib/casa/derivados-db", () => ({ guardarDerivadosUnidad: vi.fn(async () => ({ codigoConfiguracion: "F38", textoBusqueda: "" })), completarDerivadosPendientes: vi.fn(async () => 0) }));

const { mockFindUnique, mockUpdate, mockDelete, mockCountAcuerdo, mockCountDocumento, mockGetAdminUser, mockReciboFindFirst, mockReciboDeleteMany, mockRecalcular } = vi.hoisted(() => ({
  mockReciboFindFirst: vi.fn().mockResolvedValue(null),
  mockReciboDeleteMany: vi.fn(),
  mockFindUnique: vi.fn(),
  mockUpdate: vi.fn(),
  mockDelete: vi.fn(),
  mockCountAcuerdo: vi.fn(),
  mockCountDocumento: vi.fn(),
  mockGetAdminUser: vi.fn(),
  mockRecalcular: vi.fn(),
}));
vi.mock("@/lib/clientes/servicio", () => ({ recalcularClientes: mockRecalcular }));
vi.mock("@/lib/db", () => ({
  db: {
    unidad: { findUnique: mockFindUnique, update: mockUpdate, delete: mockDelete },
    acuerdoPago: { count: mockCountAcuerdo },
    documentoUnidad: { count: mockCountDocumento },
    reciboConformidad: { findFirst: mockReciboFindFirst, deleteMany: mockReciboDeleteMany },
    // PATCH y DELETE usan una transacción interactiva con el mismo mock.
    $transaction: (fn: (tx: unknown) => unknown) =>
      fn({
        unidad: { findUnique: mockFindUnique, update: mockUpdate, delete: mockDelete },
        reciboConformidad: { deleteMany: mockReciboDeleteMany },
      }),
  },
}));
vi.mock("@/lib/admin/current-user", () => ({ getAdminUser: mockGetAdminUser }));

import { GET, PATCH, DELETE } from "../route";
import { NextRequest } from "next/server";

function makeRequest(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/admin/unidades/u1", {
    method: "PATCH",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  });
}

const VALID = {
  clienteId: "cli1",
  envioId: null,
  numeroFabrica: null,
  color: null,
  modelo: null,
  configuracion: null,
  precioCliente: null,
  estadoFabricacion: "pendiente",
  provinciaDestino: null,
  localidadDestino: null,
  direccionEntrega: null,
  costoTransporteNacional: null,
  costoGrua: null,
  fechaEntregaEstimada: null,
  fechaEntrega: null,
  garantiaActivada: false,
  garantiaInicio: null,
  notas: null,
};

const params = { params: Promise.resolve({ id: "u1" }) };

describe("GET /api/admin/unidades/[id]", () => {
  beforeEach(() => vi.clearAllMocks());
  const req = new NextRequest("http://localhost/api/admin/unidades/u1");

  it("devuelve cliente y precioCliente de la unidad", async () => {
    const unidad = { id: "u1", numeroUnidad: "MOV-1", precioCliente: 42000, cliente: { id: "c1", nombre: "Ana Pérez" } };
    mockFindUnique.mockResolvedValue(unidad);
    const res = await GET(req, params);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, unidad });
    expect(mockFindUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "u1" } }));
  });

  it("404 si la unidad no existe", async () => {
    mockFindUnique.mockResolvedValue(null);
    const res = await GET(req, params);
    expect(res.status).toBe(404);
  });

  it("500 si la DB falla", async () => {
    mockFindUnique.mockRejectedValue(new Error("db down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await GET(req, params);
    expect(res.status).toBe(500);
  });
});

describe("PATCH /api/admin/unidades/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFindUnique.mockResolvedValue({ clienteId: "cli1" });
  });

  it("si la unidad cambia de cliente recalcula el estado de los dos", async () => {
    mockFindUnique.mockResolvedValueOnce({ clienteId: "cli0" });
    mockUpdate.mockResolvedValueOnce({ id: "u1", ...VALID });
    await PATCH(makeRequest(VALID), { params: Promise.resolve({ id: "u1" }) });
    expect(mockRecalcular).toHaveBeenCalledWith(expect.anything(), ["cli0", "cli1"]);
  });

  it("si sigue con el mismo cliente no recalcula", async () => {
    mockUpdate.mockResolvedValueOnce({ id: "u1", ...VALID });
    await PATCH(makeRequest(VALID), { params: Promise.resolve({ id: "u1" }) });
    expect(mockRecalcular).not.toHaveBeenCalled();
  });

  it("actualiza la unidad y devuelve 200", async () => {
    mockUpdate.mockResolvedValueOnce({ id: "u1", ...VALID });
    const res = await PATCH(makeRequest(VALID), { params: Promise.resolve({ id: "u1" }) });
    expect(res.status).toBe(200);
    const call = mockUpdate.mock.calls[0][0];
    expect(call.where).toEqual({ id: "u1" });
    expect(call.data.clienteId).toBe("cli1");
    expect(call.data.garantiaFin).toBeNull();
  });

  it("configuracion=null se guarda como Prisma.JsonNull, no como null plano", async () => {
    mockUpdate.mockResolvedValueOnce({ id: "u1", ...VALID });
    await PATCH(makeRequest(VALID), { params: Promise.resolve({ id: "u1" }) });
    const data = mockUpdate.mock.calls[0][0].data;
    // Prisma.JsonNull es un símbolo especial, no `null` — no debe ser triple-igual a null.
    expect(data.configuracion).not.toBeNull();
    expect(String(data.configuracion)).toContain("JsonNull");
  });

  it("configuracion con datos reales se pasa tal cual (no JsonNull)", async () => {
    mockUpdate.mockResolvedValueOnce({ id: "u1", ...VALID });
    await PATCH(makeRequest({ ...VALID, configuracion: { color: "gris" } }), {
      params: Promise.resolve({ id: "u1" }),
    });
    const data = mockUpdate.mock.calls[0][0].data;
    expect(data.configuracion).toEqual({ color: "gris" });
  });

  it("calcula garantiaFin +12 meses cuando hay garantiaInicio", async () => {
    mockUpdate.mockResolvedValueOnce({ id: "u1", ...VALID });
    await PATCH(makeRequest({ ...VALID, garantiaInicio: "2026-02-01" }), {
      params: Promise.resolve({ id: "u1" }),
    });
    const data = mockUpdate.mock.calls[0][0].data;
    expect(data.garantiaFin.getUTCFullYear()).toBe(2027);
  });

  it("con un Recibo en Conformidad confirmado no pisa la garantía que activó", async () => {
    mockReciboFindFirst.mockResolvedValueOnce({ id: "r1" });
    mockUpdate.mockResolvedValueOnce({ id: "u1", ...VALID });
    await PATCH(makeRequest({ ...VALID, garantiaActivada: false, garantiaInicio: "2020-01-01" }), {
      params: Promise.resolve({ id: "u1" }),
    });
    expect(mockReciboFindFirst.mock.calls[0][0].where).toEqual({ unidadId: "u1", estado: "confirmado" });
    const data = mockUpdate.mock.calls[0][0].data;
    expect(data).not.toHaveProperty("garantiaActivada");
    expect(data).not.toHaveProperty("garantiaInicio");
    expect(data).not.toHaveProperty("garantiaFin");
    expect(data.estadoFabricacion).toBe(VALID.estadoFabricacion);
  });

  it("400 si el body no es JSON válido", async () => {
    const req = new NextRequest("http://localhost/api/admin/unidades/u1", {
      method: "PATCH",
      body: "no-es-json",
      headers: { "content-type": "application/json" },
    });
    const res = await PATCH(req, { params: Promise.resolve({ id: "u1" }) });
    expect(res.status).toBe(400);
  });

  it("400 si el body no cumple el schema (estadoFabricacion inválido)", async () => {
    const res = await PATCH(makeRequest({ ...VALID, estadoFabricacion: "no-existe" }), {
      params: Promise.resolve({ id: "u1" }),
    });
    expect(res.status).toBe(400);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("500 si la DB falla", async () => {
    mockUpdate.mockRejectedValueOnce(new Error("db down"));
    const res = await PATCH(makeRequest(VALID), { params: Promise.resolve({ id: "u1" }) });
    expect(res.status).toBe(500);
  });

  it("vendedor: costo de transporte y grúa se ignoran; admin los guarda", async () => {
    mockFindUnique.mockResolvedValue({ id: "u1", garantiaActivada: false, garantiaInicio: null, estadoComercial: "disponible", estadoFabricacion: "en_produccion", clienteId: "c1" });
    mockGetAdminUser.mockResolvedValue({ id: "v1", nombre: "Vera", email: "v@x.com", rol: "vendedor" });
    mockUpdate.mockResolvedValue({ id: "u1", ...VALID });
    await PATCH(makeRequest({ ...VALID, costoTransporteNacional: 500, costoGrua: 300 }), params);
    const dataVend = mockUpdate.mock.calls.at(-1)![0].data;
    expect(dataVend).not.toHaveProperty("costoTransporteNacional");
    expect(dataVend).not.toHaveProperty("costoGrua");
    mockGetAdminUser.mockResolvedValue({ id: "a1", nombre: "Admin", email: "a@x.com", rol: "admin" });
    await PATCH(makeRequest({ ...VALID, costoTransporteNacional: 500, costoGrua: 300 }), params);
    const dataAdmin = mockUpdate.mock.calls.at(-1)![0].data;
    expect(dataAdmin.costoTransporteNacional).toBe(500);
    expect(dataAdmin.costoGrua).toBe(300);
  });
});

function makeDeleteRequest(): NextRequest {
  return new NextRequest("http://localhost/api/admin/unidades/u1", { method: "DELETE" });
}

describe("DELETE /api/admin/unidades/[id]", () => {
  beforeEach(() => vi.clearAllMocks());

  it("401 sin sesión", async () => {
    mockGetAdminUser.mockResolvedValueOnce(null);
    const res = await DELETE(makeDeleteRequest(), { params: Promise.resolve({ id: "u1" }) });
    expect(res.status).toBe(401);
  });

  it("403 si el rol no es admin", async () => {
    mockGetAdminUser.mockResolvedValueOnce({ id: "u1", nombre: "Vend", email: "v@x.com", rol: "vendedor" });
    const res = await DELETE(makeDeleteRequest(), { params: Promise.resolve({ id: "u1" }) });
    expect(res.status).toBe(403);
  });

  it("400 si tiene pagos y documentos asociados (mensaje combinado)", async () => {
    mockGetAdminUser.mockResolvedValueOnce({ id: "u1", nombre: "Admin", email: "a@x.com", rol: "admin" });
    mockCountAcuerdo.mockResolvedValueOnce(2);
    mockCountDocumento.mockResolvedValueOnce(3);
    const res = await DELETE(makeDeleteRequest(), { params: Promise.resolve({ id: "u1" }) });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain("2 pagos");
    expect(json.error).toContain("3 documentos");
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("400 si solo tiene documentos (singular)", async () => {
    mockGetAdminUser.mockResolvedValueOnce({ id: "u1", nombre: "Admin", email: "a@x.com", rol: "admin" });
    mockCountAcuerdo.mockResolvedValueOnce(0);
    mockCountDocumento.mockResolvedValueOnce(1);
    const res = await DELETE(makeDeleteRequest(), { params: Promise.resolve({ id: "u1" }) });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain("1 documento");
  });

  it("elimina y devuelve 200 cuando no tiene pagos ni documentos", async () => {
    mockGetAdminUser.mockResolvedValueOnce({ id: "u1", nombre: "Admin", email: "a@x.com", rol: "admin" });
    mockCountAcuerdo.mockResolvedValueOnce(0);
    mockCountDocumento.mockResolvedValueOnce(0);
    mockDelete.mockResolvedValueOnce({ id: "u1" });
    const res = await DELETE(makeDeleteRequest(), { params: Promise.resolve({ id: "u1" }) });
    expect(res.status).toBe(200);
    expect(mockDelete).toHaveBeenCalledWith({ where: { id: "u1" }, select: { clienteId: true } });
    // Los recibos pendientes/anulados se borran junto con la unidad.
    expect(mockReciboDeleteMany).toHaveBeenCalledWith({ where: { unidadId: "u1" } });
    expect(mockRecalcular).toHaveBeenCalledWith(expect.anything(), [undefined]);
  });

  it("400 si tiene un Recibo en Conformidad confirmado", async () => {
    mockGetAdminUser.mockResolvedValueOnce({ id: "u1", nombre: "Admin", email: "a@x.com", rol: "admin" });
    mockCountAcuerdo.mockResolvedValueOnce(0);
    mockCountDocumento.mockResolvedValueOnce(0);
    mockReciboFindFirst.mockResolvedValueOnce({ numeroRecibo: "REC-2026-001" });
    const res = await DELETE(makeDeleteRequest(), { params: Promise.resolve({ id: "u1" }) });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("REC-2026-001 confirmado");
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("500 si la DB falla al eliminar", async () => {
    mockGetAdminUser.mockResolvedValueOnce({ id: "u1", nombre: "Admin", email: "a@x.com", rol: "admin" });
    mockCountAcuerdo.mockResolvedValueOnce(0);
    mockCountDocumento.mockResolvedValueOnce(0);
    mockDelete.mockRejectedValueOnce(new Error("db down"));
    const res = await DELETE(makeDeleteRequest(), { params: Promise.resolve({ id: "u1" }) });
    expect(res.status).toBe(500);
  });
});
