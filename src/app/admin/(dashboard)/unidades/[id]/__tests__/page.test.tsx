import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("@/lib/costos/envio-db", async () => ({ obtenerParametros: async () => (await import("@/lib/costos/parametros")).PARAMETROS_POR_DEFECTO, costosDelEnvio: async () => null }));
vi.mock("@/components/admin/costos/CostoPrecioTabla", () => ({ default: ({ titulo }: { titulo?: string }) => <div>CostoPrecioTabla {titulo}</div> }));
vi.mock("@/components/admin/casa/FichaCasaForm", () => ({ default: ({ modo }: { modo: string }) => <div>FichaCasaForm {modo}</div> }));
vi.mock("@/components/admin/casa/UsarConfiguracionPedido", () => ({ default: () => <div>UsarConfiguracionPedido</div> }));
import { render, screen } from "@testing-library/react";

const {
  mockFindUnique,
  mockFindManyCliente,
  mockFindManyEnvio,
  mockFindManyAcuerdo,
  mockNotFound,
  mockGetSignedUrl,
  mockGetAdminUser,
} = vi.hoisted(() => ({
  mockFindUnique: vi.fn(),
  mockFindManyCliente: vi.fn().mockResolvedValue([]),
  mockFindManyEnvio: vi.fn().mockResolvedValue([]),
  mockFindManyAcuerdo: vi.fn().mockResolvedValue([]),
  mockNotFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  mockGetSignedUrl: vi.fn().mockResolvedValue("https://signed.example/doc.pdf"),
  mockGetAdminUser: vi.fn().mockResolvedValue({ id: "u1", nombre: "Admin", email: "a@x.com", rol: "admin" }),
}));

vi.mock("@/lib/db", () => ({
  db: {
    unidad: { findUnique: mockFindUnique },
    cliente: { findMany: mockFindManyCliente },
    envio: { findMany: mockFindManyEnvio },
    acuerdoPago: { findMany: mockFindManyAcuerdo },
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
vi.mock("@/components/admin/UnidadDetailForm", () => ({
  default: ({ mostrarCostos, initial }: { mostrarCostos?: boolean; initial: { costoTransporteNacional: number | null; costoGrua: number | null } }) => (
    <div>
      UnidadDetailForm{mostrarCostos === false ? ` sin-costos transporte=${initial.costoTransporteNacional ?? "null"} grua=${initial.costoGrua ?? "null"}` : ""}
    </div>
  ),
}));
vi.mock("@/components/admin/DocumentosPorSeccion", () => ({
  default: ({
    uploadUrl,
    documentos,
    puedeEliminar,
    secciones,
  }: {
    secciones?: { key: string }[];
    uploadUrl: string;
    documentos: { nombre: string; noEliminable?: string | null }[];
    puedeEliminar?: boolean;
  }) => (
    <div>
      {uploadUrl} — {documentos.length} docs{puedeEliminar ? " (puede eliminar)" : ""} secciones={(secciones ?? []).map((x) => x.key).join(",")}
      {documentos.map((d) => (d.noEliminable ? <p key={d.nombre}>{`${d.nombre}: ${d.noEliminable}`}</p> : null))}
    </div>
  ),
}));
vi.mock("@/components/admin/planes/PlanesUnidadSection", () => ({
  default: ({
    tipo,
    planes,
    unidad,
    rol,
    children,
  }: {
    tipo: string;
    planes: { movimientos: { comprobanteSignedUrl: string | null }[] }[];
    unidad: { precioCliente: number | null };
    rol: string;
    children?: React.ReactNode;
  }) => (
    <div>
      PlanesUnidadSection {tipo}: {planes.length} precio={unidad.precioCliente ?? "none"} rol={rol} comprobante=
      {planes[0]?.movimientos[0]?.comprobanteSignedUrl ?? "none"}
      {children}
    </div>
  ),
}));
vi.mock("@/components/admin/logistica/LogisticaUnidadReferencia", () => ({
  default: ({
    unidadId,
    envio,
    costos,
  }: {
    unidadId: string;
    envio: { id: string; numeroPI: string | null } | null;
    costos: { concepto: string; importe: number; envioNumeroPI: string | null; prorrateos: { unidadId: string; importe: number }[] }[];
  }) => (
    <div>
      LogisticaUnidadReferencia unidad={unidadId} envio={envio ? `${envio.id}:${envio.numeroPI}` : "none"} costos=
      {costos.map((c) => `${c.concepto}:${c.importe}:${c.envioNumeroPI}:${c.prorrateos.map((p) => `${p.unidadId}=${p.importe}`).join("|")}`).join(",") || "none"}
    </div>
  ),
}));
vi.mock("@/components/admin/EliminarUnidadButton", () => ({
  default: ({ cantidadPagos, cantidadDocumentos }: { cantidadPagos: number; cantidadDocumentos: number }) => (
    <div>
      EliminarUnidadButton cantidadPagos={cantidadPagos} cantidadDocumentos={cantidadDocumentos}
    </div>
  ),
}));

import UnidadDetailPage from "../page";

const UNIDAD_BASE = {
  id: "u1",
  numeroUnidad: "MOV-UNIDAD-2026-001",
  cliente: { id: "c1", nombre: "Juan García" },
  envio: null,
  documentos: [],
  recibos: [],
  configuracion: null,
  modelo: null,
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
  garantiaFin: null,
  notas: null,
  clienteId: "c1",
  envioId: null,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
};

describe("UnidadDetailPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFindManyCliente.mockResolvedValue([]);
    mockFindManyEnvio.mockResolvedValue([]);
    mockFindManyAcuerdo.mockResolvedValue([]);
  });

  it("notFound() si la unidad no existe", async () => {
    mockFindUnique.mockResolvedValueOnce(null);
    await expect(UnidadDetailPage({ params: Promise.resolve({ id: "no-existe" }) })).rejects.toThrow(
      "NEXT_NOT_FOUND"
    );
  });

  it("título alternativo cuando no hay número de unidad", async () => {
    mockFindUnique.mockResolvedValueOnce({ ...UNIDAD_BASE, numeroUnidad: null });
    render(await UnidadDetailPage({ params: Promise.resolve({ id: "u1" }) }));
    expect(screen.getByText("Unidad sin número")).toBeInTheDocument();
  });

  it("muestra el número de unidad y el link al cliente", async () => {
    mockFindUnique.mockResolvedValueOnce(UNIDAD_BASE);
    render(await UnidadDetailPage({ params: Promise.resolve({ id: "u1" }) }));
    expect(screen.getByText("MOV-UNIDAD-2026-001")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Juan García" })).toHaveAttribute("href", "/admin/clientes/c1");
  });

  it("línea de tiempo: unidad sin modelo/precio muestra 'Unidad creada' como paso actual con su acción", async () => {
    mockFindUnique.mockResolvedValueOnce(UNIDAD_BASE);
    render(await UnidadDetailPage({ params: Promise.resolve({ id: "u1" }) }));
    expect(screen.getByText("Venta cerrada")).toBeInTheDocument();
    expect(screen.getByText("Unidad creada")).toBeInTheDocument();
    expect(screen.getByText("Cobro anticipo")).toBeInTheDocument();
    expect(screen.getByText("En producción")).toBeInTheDocument();
    expect(screen.getByText("Entregado")).toBeInTheDocument();
    expect(screen.getByText("⚡ Próximo paso:")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Completar modelo y precio de la unidad/ })).toHaveAttribute(
      "href",
      "#datos-unidad"
    );
  });

  it("línea de tiempo: con un cobro registrado pero sin pago a fábrica, el paso actual es 'Pago a fábrica'", async () => {
    mockFindUnique.mockResolvedValueOnce({
      ...UNIDAD_BASE,
      modelo: "Flex 18",
      precioCliente: 50000,
      estadoFabricacion: "en_produccion",
    });
    mockFindManyAcuerdo.mockResolvedValueOnce([
      {
        id: "a1",
        unidadId: "u1",
        unidad: { numeroUnidad: "MOV-UNIDAD-2026-001", modelo: "Flex 18", estadoFabricacion: "pendiente", cliente: { id: "c1", nombre: "Juan García" } },
        tipo: "cobro",
        concepto: "venta",
        descripcion: null,
        contraparte: "Juan García",
        moneda: "USD",
        totalAcordado: 50000,
        notas: null,
        createdAt: new Date("2026-01-05T00:00:00.000Z"),
        cuotas: [],
        movimientos: [
          // 2 pagos fuera de orden cronológico — ejercita el comparador del
          // sort que busca el más antiguo (primerCobroFecha).
          { id: "m2", fecha: new Date("2026-01-20T00:00:00.000Z"), importe: 10000, modalidad: "transferencia", cuotaId: null, comprobanteUrl: null, notas: null, registradoPor: "a@x.com" },
          { id: "m1", fecha: new Date("2026-01-10T00:00:00.000Z"), importe: 15000, modalidad: "transferencia", cuotaId: null, comprobanteUrl: null, notas: null, registradoPor: "a@x.com" },
        ],
      },
    ]);
    render(await UnidadDetailPage({ params: Promise.resolve({ id: "u1" }) }));
    // El pago a fábrica es un pago a proveedor → lleva a la sección "Pagos".
    expect(screen.getByRole("link", { name: /Registrar el pago a fábrica/ })).toHaveAttribute("href", "#pagos");
    expect(screen.queryByRole("link", { name: /Registrar el cobro del anticipo/ })).not.toBeInTheDocument();
  });

  it("línea de tiempo: con cobro y pago a fábrica registrados, 'En producción' pasa a ser el paso actual", async () => {
    mockFindUnique.mockResolvedValueOnce({
      ...UNIDAD_BASE,
      modelo: "Flex 18",
      precioCliente: 50000,
      estadoFabricacion: "en_produccion",
    });
    mockFindManyAcuerdo.mockResolvedValueOnce([
      {
        id: "a1",
        unidadId: "u1",
        unidad: { numeroUnidad: "MOV-UNIDAD-2026-001", modelo: "Flex 18", estadoFabricacion: "pendiente", cliente: { id: "c1", nombre: "Juan García" } },
        tipo: "cobro",
        concepto: "venta",
        descripcion: null,
        contraparte: "Juan García",
        moneda: "USD",
        totalAcordado: 50000,
        notas: null,
        createdAt: new Date("2026-01-05T00:00:00.000Z"),
        cuotas: [],
        movimientos: [
          // 2 pagos fuera de orden cronológico — ejercita el comparador del
          // sort que busca el más antiguo (primerCobroFecha).
          { id: "m2", fecha: new Date("2026-01-20T00:00:00.000Z"), importe: 10000, modalidad: "transferencia", cuotaId: null, comprobanteUrl: null, notas: null, registradoPor: "a@x.com" },
          { id: "m1", fecha: new Date("2026-01-10T00:00:00.000Z"), importe: 15000, modalidad: "transferencia", cuotaId: null, comprobanteUrl: null, notas: null, registradoPor: "a@x.com" },
        ],
      },
      {
        id: "a2",
        unidadId: "u1",
        unidad: { numeroUnidad: "MOV-UNIDAD-2026-001", modelo: "Flex 18", estadoFabricacion: "pendiente", cliente: { id: "c1", nombre: "Juan García" } },
        tipo: "pago",
        concepto: "fabrica",
        descripcion: null,
        contraparte: "Heshi",
        moneda: "USD",
        totalAcordado: 30000,
        notas: null,
        createdAt: new Date("2026-01-12T00:00:00.000Z"),
        cuotas: [],
        movimientos: [
          { id: "m9", fecha: new Date("2026-01-15T00:00:00.000Z"), importe: 9000, modalidad: "transferencia", cuotaId: null, comprobanteUrl: null, notas: null, registradoPor: "a@x.com" },
        ],
      },
    ]);
    render(await UnidadDetailPage({ params: Promise.resolve({ id: "u1" }) }));
    expect(screen.getByRole("link", { name: /Cambiar estado a "Producción completa"/ })).toHaveAttribute("href", "#estado-fabricacion");
    expect(screen.getByRole("link", { name: /Subir PI en carpeta 04/ })).toHaveAttribute("href", "#datos-unidad");
  });

  it("línea de tiempo: con envío vinculado, la acción de carpeta 04 apunta al detalle del envío", async () => {
    mockFindUnique.mockResolvedValueOnce({
      ...UNIDAD_BASE,
      modelo: "Flex 18",
      precioCliente: 50000,
      estadoFabricacion: "en_produccion",
      envioId: "e1",
    });
    mockFindManyAcuerdo.mockResolvedValueOnce([
      {
        id: "a1",
        unidadId: "u1",
        unidad: { numeroUnidad: "MOV-UNIDAD-2026-001", modelo: "Flex 18", estadoFabricacion: "pendiente", cliente: { id: "c1", nombre: "Juan García" } },
        tipo: "cobro",
        concepto: "venta",
        descripcion: null,
        contraparte: "Juan García",
        moneda: "USD",
        totalAcordado: 50000,
        notas: null,
        createdAt: new Date("2026-01-05T00:00:00.000Z"),
        cuotas: [],
        movimientos: [
          { id: "m1", fecha: new Date("2026-01-10T00:00:00.000Z"), importe: 15000, modalidad: "transferencia", cuotaId: null, comprobanteUrl: null, notas: null, registradoPor: "a@x.com" },
        ],
      },
      {
        id: "a2",
        unidadId: "u1",
        unidad: { numeroUnidad: "MOV-UNIDAD-2026-001", modelo: "Flex 18", estadoFabricacion: "pendiente", cliente: { id: "c1", nombre: "Juan García" } },
        tipo: "pago",
        concepto: "fabrica",
        descripcion: null,
        contraparte: "Heshi",
        moneda: "USD",
        totalAcordado: 30000,
        notas: null,
        createdAt: new Date("2026-01-12T00:00:00.000Z"),
        cuotas: [],
        movimientos: [
          { id: "m9", fecha: new Date("2026-01-15T00:00:00.000Z"), importe: 9000, modalidad: "transferencia", cuotaId: null, comprobanteUrl: null, notas: null, registradoPor: "a@x.com" },
        ],
      },
    ]);
    render(await UnidadDetailPage({ params: Promise.resolve({ id: "u1" }) }));
    expect(screen.getByRole("link", { name: /Subir PI en carpeta 04/ })).toHaveAttribute(
      "href",
      "/admin/envios/e1#seccion-04_produccion"
    );
  });

  it("línea de tiempo: unidad completamente entregada no muestra ningún paso actual", async () => {
    mockFindUnique.mockResolvedValueOnce({
      ...UNIDAD_BASE,
      modelo: "Flex 18",
      precioCliente: 50000,
      estadoFabricacion: "entregado",
      fechaEntrega: new Date("2026-06-01T00:00:00.000Z"),
      envio: { id: "e1", numeroPI: "PI-001", fechaEmbarque: new Date("2026-03-01T00:00:00.000Z"), documentos: [] },
    });
    mockFindManyAcuerdo.mockResolvedValueOnce([
      {
        id: "a1",
        unidadId: "u1",
        unidad: { numeroUnidad: "MOV-UNIDAD-2026-001", modelo: "Flex 18", estadoFabricacion: "entregado", cliente: { id: "c1", nombre: "Juan García" } },
        tipo: "cobro",
        concepto: "venta",
        descripcion: null,
        contraparte: "Juan García",
        moneda: "USD",
        totalAcordado: 50000,
        notas: null,
        createdAt: new Date("2026-01-05T00:00:00.000Z"),
        cuotas: [],
        movimientos: [
          { id: "m1", fecha: new Date("2026-01-10T00:00:00.000Z"), importe: 50000, modalidad: "transferencia", cuotaId: null, comprobanteUrl: null, notas: null, registradoPor: "a@x.com" },
        ],
      },
      {
        id: "a2",
        unidadId: "u1",
        unidad: { numeroUnidad: "MOV-UNIDAD-2026-001", modelo: "Flex 18", estadoFabricacion: "pendiente", cliente: { id: "c1", nombre: "Juan García" } },
        tipo: "pago",
        concepto: "fabrica",
        descripcion: null,
        contraparte: "Heshi",
        moneda: "USD",
        totalAcordado: 30000,
        notas: null,
        createdAt: new Date("2026-01-12T00:00:00.000Z"),
        cuotas: [],
        movimientos: [
          { id: "m9", fecha: new Date("2026-01-15T00:00:00.000Z"), importe: 9000, modalidad: "transferencia", cuotaId: null, comprobanteUrl: null, notas: null, registradoPor: "a@x.com" },
        ],
      },
    ]);
    render(await UnidadDetailPage({ params: Promise.resolve({ id: "u1" }) }));
    expect(screen.queryByText("⚡ Próximo paso:")).not.toBeInTheDocument();
  });

  it("pasa la lista de envíos disponibles (serializados) al formulario de detalle", async () => {
    mockFindManyEnvio.mockResolvedValueOnce([
      { id: "e1", numeroPI: "PI-001", numeroContenedor: "CONT-1", fechaArriboEstimado: new Date("2026-06-01T00:00:00.000Z"), _count: { unidades: 2 } },
    ]);
    mockFindUnique.mockResolvedValueOnce(UNIDAD_BASE);
    // No debería tirar al serializar fechaArriboEstimado a ISO string.
    render(await UnidadDetailPage({ params: Promise.resolve({ id: "u1" }) }));
    expect(screen.getByText(/UnidadDetailForm/)).toBeInTheDocument();
  });

  it("sin envío asignado: muestra el mensaje explicativo y no consulta documentos del envío", async () => {
    mockFindUnique.mockResolvedValueOnce(UNIDAD_BASE);
    render(await UnidadDetailPage({ params: Promise.resolve({ id: "u1" }) }));
    expect(screen.getByText(/todavía no está asignada a ningún envío/i)).toBeInTheDocument();
  });

  it("con envío asignado pero sin documentos: muestra el mensaje correspondiente", async () => {
    mockFindUnique.mockResolvedValueOnce({
      ...UNIDAD_BASE,
      envio: { id: "e1", codigo: "ENV-001", numeroPI: "PI-001", documentos: [] },
    });
    render(await UnidadDetailPage({ params: Promise.resolve({ id: "u1" }) }));
    expect(screen.getByText(/el envío todavía no tiene documentos/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /ir al envío env-001/i })).toHaveAttribute("href", "/admin/envios/e1");
  });

  it("con documentos del envío: los agrupa por sección y resuelve sus URLs firmadas", async () => {
    mockFindUnique.mockResolvedValueOnce({
      ...UNIDAD_BASE,
      envio: {
        id: "e1",
        numeroPI: "PI-001",
        documentos: [
          { id: "d1", seccion: "05_embarque", nombre: "bl.pdf", descripcion: null, subidoPor: "a@x.com", createdAt: new Date(), url: "envios/e1/bl.pdf" },
        ],
      },
    });
    render(await UnidadDetailPage({ params: Promise.resolve({ id: "u1" }) }));
    expect(mockGetSignedUrl).toHaveBeenCalledWith("documentos-movara", "envios/e1/bl.pdf");
    expect(screen.getByText("bl.pdf")).toBeInTheDocument();
    expect(screen.getByText("Ver")).toBeInTheDocument();
  });

  it("documento del envío sin URL firmada muestra 'No disponible'", async () => {
    mockGetSignedUrl.mockResolvedValueOnce(null);
    mockFindUnique.mockResolvedValueOnce({
      ...UNIDAD_BASE,
      envio: {
        id: "e1",
        numeroPI: null,
        documentos: [
          { id: "d1", seccion: "05_embarque", nombre: "bl.pdf", descripcion: null, subidoPor: "a@x.com", createdAt: new Date(), url: "envios/e1/bl.pdf" },
        ],
      },
    });
    render(await UnidadDetailPage({ params: Promise.resolve({ id: "u1" }) }));
    expect(screen.getByText("No disponible")).toBeInTheDocument();
  });

  it("pasa los documentos propios de la unidad a DocumentosPorSeccion", async () => {
    mockFindUnique.mockResolvedValueOnce({
      ...UNIDAD_BASE,
      documentos: [
        { id: "d1", seccion: "01_cliente", nombre: "dni.pdf", descripcion: null, subidoPor: "a@x.com", createdAt: new Date(), url: "unidades/u1/dni.pdf" },
      ],
    });
    render(await UnidadDetailPage({ params: Promise.resolve({ id: "u1" }) }));
    expect(screen.getByText(/\/api\/admin\/unidades\/u1\/documentos — 1 docs \(puede eliminar\)/)).toBeInTheDocument();
  });

  it("consulta los acuerdos de la unidad y separa la sección Cobranza (cobro) de la sección Pagos (pago)", async () => {
    mockFindUnique.mockResolvedValueOnce(UNIDAD_BASE);
    mockFindManyAcuerdo.mockResolvedValueOnce([
      {
        id: "a1",
        unidadId: "u1",
        unidad: {
          numeroUnidad: "MOV-UNIDAD-2026-001",
          modelo: "Flex 18",
          estadoFabricacion: "pendiente",
          cliente: { id: "c1", nombre: "Juan García" },
        },
        tipo: "cobro",
        concepto: "venta",
        descripcion: null,
        contraparte: "Juan García",
        moneda: "USD",
        totalAcordado: 50000,
        notas: null,
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
        cuotas: [],
        movimientos: [],
      },
    ]);
    render(await UnidadDetailPage({ params: Promise.resolve({ id: "u1" }) }));
    expect(mockFindManyAcuerdo).toHaveBeenCalledWith(expect.objectContaining({ where: { unidadId: "u1" } }));
    expect(screen.getByText(/PlanesUnidadSection cobro: 1 precio=none rol=admin/)).toBeInTheDocument();
    expect(screen.getByText(/PlanesUnidadSection pago: 0/)).toBeInTheDocument();
  });

  it("rol admin ve el botón de eliminar con las cantidades de pagos y documentos", async () => {
    mockFindUnique.mockResolvedValueOnce({
      ...UNIDAD_BASE,
      documentos: [
        { id: "d1", seccion: "01_cliente", nombre: "doc.pdf", descripcion: null, subidoPor: "a@x.com", createdAt: new Date("2026-01-01T00:00:00.000Z"), url: "u1/doc.pdf" },
      ],
    });
    mockFindManyAcuerdo.mockResolvedValueOnce([
      {
        id: "a1",
        unidad: { numeroUnidad: "MOV-1", modelo: null, estadoFabricacion: "pendiente", cliente: { id: "c1", nombre: "Juan" } },
        tipo: "cobro",
        concepto: "venta",
        descripcion: null,
        contraparte: "Juan",
        moneda: "USD",
        totalAcordado: 1000,
        notas: null,
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
        cuotas: [],
        movimientos: [],
      },
    ]);
    render(await UnidadDetailPage({ params: Promise.resolve({ id: "u1" }) }));
    expect(screen.getByText("EliminarUnidadButton cantidadPagos=1 cantidadDocumentos=1")).toBeInTheDocument();
  });

  it("rol vendedor no ve el botón de eliminar", async () => {
    mockGetAdminUser.mockResolvedValueOnce({ id: "u2", nombre: "Vend", email: "v@x.com", rol: "vendedor" });
    mockFindUnique.mockResolvedValueOnce(UNIDAD_BASE);
    render(await UnidadDetailPage({ params: Promise.resolve({ id: "u1" }) }));
    expect(screen.queryByText(/EliminarUnidadButton/)).not.toBeInTheDocument();
    expect(screen.queryByText(/puede eliminar/)).not.toBeInTheDocument();
  });

  it("el PDF del Recibo en Conformidad confirmado no se puede eliminar; el resto sí", async () => {
    const doc = (id: string, url: string) => ({
      id, seccion: "07_entrega", nombre: `${id}.pdf`, descripcion: null, subidoPor: "a@x.com", createdAt: new Date(), url,
    });
    const recibo = {
      id: "r1", numeroRecibo: "REC-2026-004", estado: "confirmado", fechaEntrega: new Date(), confirmadoAt: new Date(),
      pdfPath: "unidades/u1/REC.pdf",
    };
    mockFindUnique.mockResolvedValueOnce({
      ...UNIDAD_BASE,
      documentos: [doc("recibo", "unidades/u1/REC.pdf"), doc("acta", "unidades/u1/acta.pdf")],
      recibos: [recibo],
    });
    render(await UnidadDetailPage({ params: Promise.resolve({ id: "u1" }) }));
    expect(screen.getByText(/\/api\/admin\/unidades\/u1\/documentos — 2 docs \(puede eliminar\)/)).toBeInTheDocument();
    expect(screen.getByText("recibo.pdf: Recibo REC-2026-004 confirmado — no se puede eliminar")).toBeInTheDocument();
    expect(screen.queryByText(/acta\.pdf:/)).not.toBeInTheDocument();

    // Un recibo pendiente no bloquea nada.
    mockFindUnique.mockResolvedValueOnce({
      ...UNIDAD_BASE,
      documentos: [doc("recibo2", "unidades/u1/REC.pdf")],
      recibos: [{ ...recibo, estado: "pendiente" }],
    });
    render(await UnidadDetailPage({ params: Promise.resolve({ id: "u1" }) }));
    expect(screen.queryByText(/recibo2\.pdf:/)).not.toBeInTheDocument();
  });

  it("Pagos a proveedores: referencia de solo lectura a la logística internacional del envío vinculado", async () => {
    mockFindUnique.mockResolvedValueOnce({
      ...UNIDAD_BASE,
      envioId: "e1",
      envio: {
        id: "e1",
        numeroPI: "PI-001",
        numeroContenedor: "MSCU1",
        fechaEmbarque: null,
        documentos: [],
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
            comprobanteUrl: null,
            notas: null,
            prorrateado: true,
            createdAt: new Date("2026-09-01T00:00:00.000Z"),
            prorrateos: [{ unidadId: "u1", importe: 2100, unidad: { numeroUnidad: "MOV-UNIDAD-2026-001" } }],
          },
        ],
      },
    });
    render(await UnidadDetailPage({ params: Promise.resolve({ id: "u1" }) }));
    // Solo dentro de la sección de Pagos (no en Cobranza).
    expect(screen.getAllByText(/LogisticaUnidadReferencia/)).toHaveLength(1);
    expect(screen.getByText(/PlanesUnidadSection pago/)).toHaveTextContent(
      "LogisticaUnidadReferencia unidad=u1 envio=e1:PI-001 costos=flete:4200:PI-001:u1=2100"
    );
  });

  it("sin envío: la referencia lo indica (envío null, sin costos)", async () => {
    mockFindUnique.mockResolvedValueOnce(UNIDAD_BASE);
    render(await UnidadDetailPage({ params: Promise.resolve({ id: "u1" }) }));
    expect(screen.getByText(/LogisticaUnidadReferencia unidad=u1 envio=none costos=none/)).toBeInTheDocument();
  });

  it("vendedor: ve precio de lista y pactado, pero no cobranza, pagos, costos ni documentos financieros", async () => {
    mockGetAdminUser.mockResolvedValueOnce({ id: "v1", nombre: "Vera", email: "v@x.com", rol: "vendedor" });
    mockFindUnique.mockResolvedValueOnce({
      ...UNIDAD_BASE,
      modelo: "Flex 38",
      precioCliente: 26390,
      costoTransporteNacional: 1600,
      costoGrua: 450,
      documentos: [
        { id: "du1", seccion: "02_contrato", tipoDocumento: null, nombre: "contrato.pdf", descripcion: null, subidoPor: "a@x.com", createdAt: new Date(), url: "u/contrato.pdf" },
        { id: "du2", seccion: "03_pagos", tipoDocumento: null, nombre: "transferencia.pdf", descripcion: null, subidoPor: "a@x.com", createdAt: new Date(), url: "u/transf.pdf" },
        { id: "du3", seccion: "02_contrato", tipoDocumento: "factura", nombre: "factura.pdf", descripcion: null, subidoPor: "a@x.com", createdAt: new Date(), url: "u/factura.pdf" },
      ],
      envio: {
        id: "e1",
        numeroPI: "26103001",
        costosLogistica: [],
        documentos: [
          { id: "d1", seccion: "04_produccion", tipoDocumento: "pi", nombre: "pi-heshi.pdf", descripcion: null, subidoPor: "a@x.com", createdAt: new Date(), url: "envios/e1/pi.pdf" },
          { id: "d2", seccion: "04_produccion", tipoDocumento: "fotos", nombre: "fotos-fabrica.jpg", descripcion: null, subidoPor: "a@x.com", createdAt: new Date(), url: "envios/e1/fotos.jpg" },
        ],
      },
    });
    mockGetSignedUrl.mockResolvedValue("https://signed/x");
    render(await UnidadDetailPage({ params: Promise.resolve({ id: "u1" }) }));
    // Precio: lista (parámetro Flex 38 = 26.000) y pactado.
    expect(document.body.textContent).toMatch(/26\.390/);
    expect(document.body.textContent).toMatch(/26\.000/);
    // Nada de cobranza, pagos, logística ni costos.
    expect(mockFindManyAcuerdo).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "__ninguno__" } }));
    expect(screen.queryByText(/PlanesUnidadSection/)).not.toBeInTheDocument();
    expect(screen.queryByText(/LogisticaUnidadReferencia/)).not.toBeInTheDocument();
    expect(screen.queryByText(/CostoPrecioTabla/)).not.toBeInTheDocument();
    expect(screen.getByText(/UnidadDetailForm/)).toHaveTextContent("sin-costos transporte=null grua=null");
    // Documentos: solo el contrato (unidad) y las fotos (envío); los otros ni se firman.
    expect(screen.getByText(/\/api\/admin\/unidades\/u1\/documentos/)).toHaveTextContent("1 docs");
    expect(screen.getByText(/\/api\/admin\/unidades\/u1\/documentos/).textContent).not.toMatch(/03_pagos/);
    expect(screen.getByText(/\/api\/admin\/unidades\/u1\/documentos/).textContent).toMatch(/02_contrato/);
    expect(screen.getByText("fotos-fabrica.jpg")).toBeInTheDocument();
    expect(screen.queryByText("pi-heshi.pdf")).not.toBeInTheDocument();
    const firmados = mockGetSignedUrl.mock.calls.map((c) => c[1]);
    expect(firmados.sort()).toEqual(["envios/e1/fotos.jpg", "u/contrato.pdf"]);
  });
});
