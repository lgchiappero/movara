// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("@/lib/casa/derivados-db", () => ({ guardarDerivadosUnidad: vi.fn(async () => ({ codigoConfiguracion: "F38", textoBusqueda: "" })), completarDerivadosPendientes: vi.fn(async () => 0) }));

const { mockGetAdminUser, mockFindUnique, mockCreate, mockUploadDocument } = vi.hoisted(() => ({
  mockGetAdminUser: vi.fn(),
  mockFindUnique: vi.fn(),
  mockCreate: vi.fn(),
  mockUploadDocument: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/db", () => ({
  db: {
    unidad: { findUnique: mockFindUnique },
    documentoUnidad: { create: mockCreate },
  },
}));
vi.mock("@/lib/admin/current-user", () => ({ getAdminUser: mockGetAdminUser }));
const { mockInfoArchivo, mockEliminarArchivo } = vi.hoisted(() => ({
  mockInfoArchivo: vi.fn(),
  mockEliminarArchivo: vi.fn(),
}));
vi.mock("@/lib/admin/storage", () => ({
  buildStoragePath: (scope: string, id: string, filename: string) => `${scope}/${id}/${filename}`,
  uploadDocument: mockUploadDocument,
  BUCKET_MOVARA: "documentos-movara",
  BUCKET_PEDIDOS: "documentos-pedidos",
  crearUrlSubida: vi.fn(),
  infoArchivo: mockInfoArchivo,
  eliminarArchivo: mockEliminarArchivo,
}));

import { POST } from "../route";
import { NextRequest } from "next/server";

const SESSION = { id: "u1", nombre: "Admin", email: "admin@movara.com.ar", rol: "admin" };

function makeFormRequest(fields: Record<string, string | File>): NextRequest {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  return new NextRequest("http://localhost/api/admin/unidades/u1/documentos", { method: "POST", body: form });
}

function pdfFile(name = "dni.pdf"): File {
  return new File([new Uint8Array([1, 2, 3])], name, { type: "application/pdf" });
}

describe("POST /api/admin/unidades/[id]/documentos", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAdminUser.mockResolvedValue(SESSION);
    mockFindUnique.mockResolvedValue({ id: "u1" });
    mockUploadDocument.mockResolvedValue(undefined);
  });

  it("401 sin sesión", async () => {
    mockGetAdminUser.mockResolvedValueOnce(null);
    const res = await POST(makeFormRequest({ file: pdfFile(), seccion: "01_cliente" }), {
      params: Promise.resolve({ id: "u1" }),
    });
    expect(res.status).toBe(401);
  });

  it("404 si la unidad no existe", async () => {
    mockFindUnique.mockResolvedValueOnce(null);
    const res = await POST(makeFormRequest({ file: pdfFile(), seccion: "01_cliente" }), {
      params: Promise.resolve({ id: "no-existe" }),
    });
    expect(res.status).toBe(404);
  });

  it("400 si falta el archivo", async () => {
    const res = await POST(makeFormRequest({ seccion: "01_cliente" }), { params: Promise.resolve({ id: "u1" }) });
    expect(res.status).toBe(400);
  });

  it("400 si la sección no es una de las 6 de la unidad (ej. una del envío)", async () => {
    const res = await POST(makeFormRequest({ file: pdfFile(), seccion: "05_embarque" }), {
      params: Promise.resolve({ id: "u1" }),
    });
    expect(res.status).toBe(400);
  });

  it("400 si el tipo de archivo no está permitido", async () => {
    const exe = new File([new Uint8Array([1])], "malware.exe", { type: "application/x-msdownload" });
    const res = await POST(makeFormRequest({ file: exe, seccion: "01_cliente" }), {
      params: Promise.resolve({ id: "u1" }),
    });
    expect(res.status).toBe(400);
  });

  it("500 si la subida a Storage falla", async () => {
    mockUploadDocument.mockRejectedValueOnce(new Error("storage down"));
    const res = await POST(makeFormRequest({ file: pdfFile(), seccion: "01_cliente" }), {
      params: Promise.resolve({ id: "u1" }),
    });
    expect(res.status).toBe(500);
  });

  it("201 — sube el archivo y crea el DocumentoUnidad", async () => {
    mockCreate.mockResolvedValueOnce({ id: "doc1" });
    const res = await POST(makeFormRequest({ file: pdfFile(), seccion: "01_cliente" }), {
      params: Promise.resolve({ id: "u1" }),
    });
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.id).toBe("doc1");
    expect(json.path).toBe("unidades/u1/dni.pdf");
    expect(mockCreate).toHaveBeenCalledWith({
      data: {
        unidadId: "u1",
        seccion: "01_cliente",
        nombre: "dni.pdf",
        descripcion: null,
        url: "unidades/u1/dni.pdf",
        tipo: "application/pdf",
        tipoDocumento: null,
        subidoPor: SESSION.email,
      },
    });
  });

  it("guarda la descripción cuando viene en el form", async () => {
    mockCreate.mockResolvedValueOnce({ id: "doc1" });
    await POST(makeFormRequest({ file: pdfFile(), seccion: "03_pagos", descripcion: "Anticipo 30%" }), {
      params: Promise.resolve({ id: "u1" }),
    });
    expect(mockCreate).toHaveBeenCalledWith({ data: expect.objectContaining({ descripcion: "Anticipo 30%" }) });
  });

  it("400 si el formData no se puede parsear", async () => {
    const req = new NextRequest("http://localhost/api/admin/unidades/u1/documentos", {
      method: "POST",
      body: "no-es-form-data",
      headers: { "content-type": "multipart/form-data" },
    });
    const res = await POST(req, { params: Promise.resolve({ id: "u1" }) });
    expect(res.status).toBe(400);
  });

  describe("tipo de documento y permisos (vendedor)", () => {
    const ctx = { params: Promise.resolve({ id: "u1" }) };
    it("vendedor: carpeta 03 de pagos o documento financiero → 403; contrato o fotos, sí", async () => {
      mockGetAdminUser.mockResolvedValue({ id: "v1", nombre: "Vera", email: "vera@movara.com.ar", rol: "vendedor" });
      const pagos = await POST(makeFormRequest({ file: pdfFile(), seccion: "03_pagos" }), ctx);
      expect(pagos.status).toBe(403);
      const factura = await POST(makeFormRequest({ file: pdfFile(), seccion: "02_contrato", tipoDocumento: "factura" }), ctx);
      expect(factura.status).toBe(403);
      expect(mockCreate).not.toHaveBeenCalled();
      mockCreate.mockResolvedValue({ id: "d3" });
      expect((await POST(makeFormRequest({ file: pdfFile(), seccion: "02_contrato" }), ctx)).status).toBe(201);
      expect((await POST(makeFormRequest({ file: pdfFile(), seccion: "07_entrega", tipoDocumento: "fotos" }), ctx)).status).toBe(201);
    });
  });
});
