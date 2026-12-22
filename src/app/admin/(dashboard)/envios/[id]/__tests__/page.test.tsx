import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("@/lib/costos/envio-db", async () => ({ obtenerParametros: async () => (await import("@/lib/costos/parametros")).PARAMETROS_POR_DEFECTO, costosDelEnvio: async () => null }));
vi.mock("@/components/admin/costos/CostoPrecioTabla", () => ({ default: () => <div>CostoPrecioTabla</div> }));
vi.mock("@/components/admin/costos/PagosEnvioSection", () => ({ default: ({ planes }: { planes: unknown[] }) => <div>PagosEnvioSection planes={planes.length}</div> }));
import { render, screen } from "@testing-library/react";

const { mockFindUnique, mockFindManyUnidad, mockNotFound, mockGetSignedUrl, mockGetAdminUser } = vi.hoisted(() => ({
  mockFindUnique: vi.fn(),
  mockFindManyUnidad: vi.fn(),
  mockNotFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  mockGetSignedUrl: vi.fn().mockResolvedValue("https://signed.example/doc.pdf"),
  mockGetAdminUser: vi.fn().mockResolvedValue({ id: "u1", nombre: "Admin", email: "a@x.com", rol: "admin" }),
}));

const ultimoEnvio = vi.hoisted(() => ({ valor: null as unknown }));
const { mockCostosFindMany, mockAcuerdosFindMany } = vi.hoisted(() => ({
  mockCostosFindMany: vi.fn(async () => (ultimoEnvio.valor as { costosLogistica?: unknown[] } | null)?.costosLogistica ?? []),
  mockAcuerdosFindMany: vi.fn(async () => []),
}));
vi.mock("@/lib/db", () => ({
  db: {
    envio: {
      findUnique: async (...args: unknown[]) => {
        const r = await mockFindUnique(...args);
        ultimoEnvio.valor = r;
        return r;
      },
    },
    unidad: { findMany: mockFindManyUnidad },
    costoLogistica: { findMany: mockCostosFindMany },
    acuerdoPago: { findMany: mockAcuerdosFindMany },
  },
}));
vi.mock("@/lib/admin/current-user", () => ({ getAdminUser: mockGetAdminUser }));
vi.mock("next/navigation", () => ({ notFound: mockNotFound }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));
vi.mock("@/lib/admin/storage", () => ({ getSignedUrl: mockGetSignedUrl, BUCKET_MOVARA: "documentos-movara" }));
vi.mock("@/components/admin/EnvioDetailForm", () => ({
  default: ({ cantidadUnidades, initial, mostrarCostos }: { cantidadUnidades: number; initial: { estado: string; proveedor: string | null; costoFlete?: number | null }; mostrarCostos?: boolean }) => (
    <div>
      EnvioDetailForm unidades={cantidadUnidades} estado={initial.estado} proveedor={initial.proveedor ?? "—"}
      {mostrarCostos === false ? ` sin-costos flete=${initial.costoFlete ?? "null"}` : ""}
    </div>
  ),
}));
vi.mock("@/components/admin/AgregarUnidadSelector", () => ({
  default: ({ unidadesDisponibles }: { unidadesDisponibles: unknown[] }) => (
    <div>Disponibles: {unidadesDisponibles.length}</div>
  ),
}));
vi.mock("@/components/admin/UnidadEnvioRow", () => ({
  default: ({ unidad }: { unidad: { numeroUnidad: string | null; numeroFabrica: string | null; color: string | null } }) => (
    <div>
      Fila: {unidad.numeroUnidad} · fábrica {unidad.numeroFabrica ?? "—"} · color {unidad.color ?? "—"}
    </div>
  ),
}));
vi.mock("@/components/admin/DocumentosPorSeccion", () => ({
  default: ({ documentos, puedeEliminar, tiposDocumento }: { documentos: { nombre: string }[]; puedeEliminar?: boolean; tiposDocumento?: string[] }) => (
    <div>
      Documentos: {documentos.length}
      {puedeEliminar ? " (puede eliminar)" : ""}
      {` [${documentos.map((d) => d.nombre).join(",")}] tipos=${(tiposDocumento ?? []).join(",")}`}
    </div>
  ),
}));
vi.mock("@/components/admin/EliminarEnvioButton", () => ({
  default: ({ cantidadUnidades }: { cantidadUnidades: number }) => (
    <div>EliminarEnvioButton cantidadUnidades={cantidadUnidades}</div>
  ),
}));

vi.mock("@/components/admin/logistica/CostosLogisticaSection", () => ({
  default: ({
    envio,
    costos,
    rol,
  }: {
    envio: { id: string; numeroPI: string | null; cantidadUnidades: number };
    costos: { concepto: string; importe: number; comprobanteSignedUrl: string | null; envioNumeroPI: string | null }[];
    rol: string;
  }) => (
    <div>
      CostosLogisticaSection envio={envio.id} unidades={envio.cantidadUnidades} rol={rol} costos=
      {costos.map((c) => `${c.concepto}:${c.importe}:${c.envioNumeroPI}:${c.comprobanteSignedUrl ?? "sin"}`).join(",") || "none"}
    </div>
  ),
}));

import EnvioDetailPage from "../page";

const ENVIO_BASE = {
  id: "e1",
  codigo: null as string | null,
  estado: "en_preparacion",
  proveedor: null as string | null,
  tipoContenedor: null,
  puertoOrigen: null,
  numeroPI: "PI-001",
  numeroContenedor: "MSCU1234567",
  unidades: [],
  documentos: [],
  costosLogistica: [],
};

describe("EnvioDetailPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFindManyUnidad.mockResolvedValue([]);
  });

  it("notFound() si el envío no existe", async () => {
    mockFindUnique.mockResolvedValueOnce(null);
    await expect(EnvioDetailPage({ params: Promise.resolve({ id: "no-existe" }) })).rejects.toThrow(
      "NEXT_NOT_FOUND"
    );
  });

  it("título alternativo cuando no hay código ni PI", async () => {
    mockFindUnique.mockResolvedValueOnce({ ...ENVIO_BASE, numeroPI: null });
    render(await EnvioDetailPage({ params: Promise.resolve({ id: "e1" }) }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Envío sin código");
  });

  it("título con la PI si todavía no tiene código", async () => {
    mockFindUnique.mockResolvedValueOnce(ENVIO_BASE);
    render(await EnvioDetailPage({ params: Promise.resolve({ id: "e1" }) }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Envío PI PI-001");
  });

  it("título con el código, estado, PI y proveedor; el formulario recibe la cantidad de unidades", async () => {
    mockFindUnique.mockResolvedValueOnce({
      ...ENVIO_BASE,
      codigo: "ENV-002",
      numeroPI: "26103001",
      proveedor: "Heshi",
      unidades: [
        { id: "u1", numeroUnidad: "MOV-UNIDAD-2026-010", numeroFabrica: "2056", color: "Grafito", modelo: "Flex 38", estadoFabricacion: "pendiente", cliente: { nombre: "Stock" } },
        { id: "u2", numeroUnidad: "MOV-UNIDAD-2026-011", numeroFabrica: "2357", color: null, modelo: "Flex 38", estadoFabricacion: "pendiente", cliente: { nombre: "Stock" } },
      ],
    });
    render(await EnvioDetailPage({ params: Promise.resolve({ id: "e2" }) }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Envío ENV-002");
    expect(screen.getByText("En preparación")).toBeInTheDocument();
    expect(screen.getByText("PI 26103001")).toBeInTheDocument();
    expect(screen.getByText("· Heshi")).toBeInTheDocument();
    expect(screen.getByText(/EnvioDetailForm unidades=2 estado=en_preparacion proveedor=Heshi/)).toBeInTheDocument();
    expect(screen.getByText("Fila: MOV-UNIDAD-2026-010 · fábrica 2056 · color Grafito")).toBeInTheDocument();
    expect(screen.getByText("Fila: MOV-UNIDAD-2026-011 · fábrica 2357 · color —")).toBeInTheDocument();
    expect(screen.getByText("Unidades en este envío (2)")).toBeInTheDocument();
  });

  it("pasa las unidades sin envío asignado al selector de agregar", async () => {
    mockFindUnique.mockResolvedValueOnce(ENVIO_BASE);
    mockFindManyUnidad.mockResolvedValueOnce([{ id: "u1", numeroUnidad: null, cliente: { nombre: "Juan" } }]);
    render(await EnvioDetailPage({ params: Promise.resolve({ id: "e1" }) }));
    expect(screen.getByText("Disponibles: 1")).toBeInTheDocument();
    expect(mockFindManyUnidad).toHaveBeenCalledWith(
      expect.objectContaining({ where: { envioId: null } })
    );
  });

  it("muestra el mensaje de 'sin unidades asignadas' cuando el envío está vacío", async () => {
    mockFindUnique.mockResolvedValueOnce(ENVIO_BASE);
    render(await EnvioDetailPage({ params: Promise.resolve({ id: "e1" }) }));
    expect(screen.getByText(/todavía no hay unidades asignadas/i)).toBeInTheDocument();
  });

  it("renderiza una fila por cada unidad asignada", async () => {
    mockFindUnique.mockResolvedValueOnce({
      ...ENVIO_BASE,
      unidades: [
        { id: "u1", numeroUnidad: "MOV-UNIDAD-2026-001", modelo: "Flex 18", estadoFabricacion: "pendiente", cliente: { nombre: "Juan" } },
      ],
    });
    render(await EnvioDetailPage({ params: Promise.resolve({ id: "e1" }) }));
    expect(screen.getByText(/^Fila: MOV-UNIDAD-2026-001/)).toBeInTheDocument();
  });

  it("resuelve las URLs firmadas de los documentos del envío", async () => {
    mockFindUnique.mockResolvedValueOnce({
      ...ENVIO_BASE,
      documentos: [
        { id: "d1", seccion: "05_embarque", nombre: "bl.pdf", descripcion: null, subidoPor: "a@x.com", createdAt: new Date(), url: "envios/e1/bl.pdf" },
      ],
    });
    render(await EnvioDetailPage({ params: Promise.resolve({ id: "e1" }) }));
    expect(mockGetSignedUrl).toHaveBeenCalledWith("documentos-movara", "envios/e1/bl.pdf");
    expect(screen.getByText(/Documentos: 1 \(puede eliminar\)/)).toBeInTheDocument();
  });

  it("rol admin ve el botón de eliminar con la cantidad de unidades", async () => {
    mockFindUnique.mockResolvedValueOnce({
      ...ENVIO_BASE,
      unidades: [{ id: "u1", numeroUnidad: "MOV-1", modelo: null, estadoFabricacion: "pendiente", cliente: { nombre: "Juan" } }],
    });
    render(await EnvioDetailPage({ params: Promise.resolve({ id: "e1" }) }));
    expect(screen.getByText("EliminarEnvioButton cantidadUnidades=1")).toBeInTheDocument();
  });

  it("rol vendedor no ve el botón de eliminar", async () => {
    mockGetAdminUser.mockResolvedValueOnce({ id: "u2", nombre: "Vend", email: "v@x.com", rol: "vendedor" });
    mockFindUnique.mockResolvedValueOnce(ENVIO_BASE);
    render(await EnvioDetailPage({ params: Promise.resolve({ id: "e1" }) }));
    expect(screen.queryByText(/EliminarEnvioButton/)).not.toBeInTheDocument();
    expect(screen.queryByText(/puede eliminar/)).not.toBeInTheDocument();
  });

  it("rol admin puede eliminar documentos del envío", async () => {
    mockFindUnique.mockResolvedValueOnce(ENVIO_BASE);
    render(await EnvioDetailPage({ params: Promise.resolve({ id: "e1" }) }));
    expect(screen.getByText(/puede eliminar/)).toBeInTheDocument();
  });

  it("sección de costos de logística internacional: costos del envío serializados, con comprobante firmado", async () => {
    mockGetAdminUser.mockResolvedValue({ id: "u1", nombre: "Admin", email: "a@x.com", rol: "admin" });
    mockGetSignedUrl.mockResolvedValue("https://signed/flete.pdf");
    mockFindUnique.mockResolvedValueOnce({
      ...ENVIO_BASE,
      unidades: [
        { id: "u1", numeroUnidad: "MOV-1", modelo: null, estadoFabricacion: "embarcado", createdAt: new Date(), cliente: { nombre: "Ana" } },
      ],
      costosLogistica: [
        {
          id: "c1",
          envioId: "e1",
          concepto: "flete",
          descripcion: null,
          moneda: "USD",
          importe: 4200,
          fecha: new Date("2026-09-01T00:00:00.000Z"),
          estado: "pagado",
          comprobanteUrl: "logistica/e1/flete.pdf",
          notas: null,
          prorrateado: false,
          createdAt: new Date("2026-09-01T00:00:00.000Z"),
          prorrateos: [],
        },
        {
          id: "c2",
          envioId: "e1",
          concepto: "vep",
          descripcion: null,
          moneda: "ARS",
          importe: 150000,
          fecha: new Date("2026-09-20T00:00:00.000Z"),
          estado: "pendiente",
          comprobanteUrl: null,
          notas: null,
          prorrateado: false,
          createdAt: new Date("2026-09-20T00:00:00.000Z"),
          prorrateos: [],
        },
      ],
    });
    render(await EnvioDetailPage({ params: Promise.resolve({ id: "e1" }) }));
    expect(screen.getByText(/CostosLogisticaSection envio=e1 unidades=1 rol=admin/)).toBeInTheDocument();
    expect(screen.getByText(/costos=flete:4200:PI-001:https:\/\/signed\/flete.pdf,vep:150000:PI-001:sin/)).toBeInTheDocument();
    expect(mockGetSignedUrl).toHaveBeenCalledWith("documentos-movara", "logistica/e1/flete.pdf");
  });

  it("vendedor: no ve costos, pagos ni rentabilidad, ni documentos financieros (ni se consultan ni se firman)", async () => {
    mockGetAdminUser.mockResolvedValueOnce({ id: "v1", nombre: "Vera", email: "v@x.com", rol: "vendedor" });
    mockFindUnique.mockResolvedValueOnce({
      ...ENVIO_BASE,
      costoFlete: 7700,
      unidades: [{ id: "u1", numeroUnidad: "MOV-1", modelo: null, estadoFabricacion: "embarcado", createdAt: new Date(), cliente: { nombre: "Ana" } }],
      documentos: [
        { id: "d1", seccion: "04_produccion", tipoDocumento: "pi", nombre: "pi.pdf", descripcion: null, subidoPor: "a@x.com", createdAt: new Date(), url: "envios/e1/pi.pdf" },
        { id: "d2", seccion: "04_produccion", tipoDocumento: "cotizacion", nombre: "gemmia.pdf", descripcion: null, subidoPor: "a@x.com", createdAt: new Date(), url: "envios/e1/gemmia.pdf" },
        { id: "d3", seccion: "04_produccion", tipoDocumento: "fotos", nombre: "fotos.jpg", descripcion: null, subidoPor: "a@x.com", createdAt: new Date(), url: "envios/e1/fotos.jpg" },
        { id: "d4", seccion: "05_embarque", tipoDocumento: null, nombre: "viejo.pdf", descripcion: null, subidoPor: "a@x.com", createdAt: new Date(), url: "envios/e1/viejo.pdf" },
      ],
    });
    render(await EnvioDetailPage({ params: Promise.resolve({ id: "e1" }) }));
    expect(screen.getByText(/Documentos: 1/)).toHaveTextContent("[fotos.jpg] tipos=fotos,inspeccion");
    expect(screen.queryByText(/puede eliminar/)).not.toBeInTheDocument();
    expect(mockGetSignedUrl).toHaveBeenCalledTimes(1);
    expect(mockGetSignedUrl).toHaveBeenCalledWith("documentos-movara", "envios/e1/fotos.jpg");
    expect(screen.getByText(/EnvioDetailForm/)).toHaveTextContent("sin-costos flete=null");
    expect(screen.queryByText(/CostosLogisticaSection/)).not.toBeInTheDocument();
    expect(screen.queryByText(/CostoPrecioTabla/)).not.toBeInTheDocument();
    expect(screen.queryByText(/PagosEnvioSection/)).not.toBeInTheDocument();
    expect(mockCostosFindMany).not.toHaveBeenCalled();
    expect(mockAcuerdosFindMany).not.toHaveBeenCalled();
    expect(document.body.textContent).not.toMatch(/7700|7\.700/);
  });

  it("admin: ve costos, la tabla de precio/ganancia y los pagos del envío; todos los documentos", async () => {
    mockGetAdminUser.mockResolvedValueOnce({ id: "a1", nombre: "Admin", email: "a@x.com", rol: "admin" });
    mockFindUnique.mockResolvedValueOnce({
      ...ENVIO_BASE,
      documentos: [
        { id: "d1", seccion: "04_produccion", tipoDocumento: "pi", nombre: "pi.pdf", descripcion: null, subidoPor: "a@x.com", createdAt: new Date(), url: "envios/e1/pi.pdf" },
      ],
    });
    render(await EnvioDetailPage({ params: Promise.resolve({ id: "e1" }) }));
    expect(screen.getByText(/Documentos: 1/)).toHaveTextContent("[pi.pdf]");
    expect(screen.getByText(/CostosLogisticaSection/)).toBeInTheDocument();
    expect(screen.getByText(/PagosEnvioSection planes=0/)).toBeInTheDocument();
    expect(mockAcuerdosFindMany).toHaveBeenCalledWith(expect.objectContaining({ where: { envioId: "e1" } }));
  });
});
