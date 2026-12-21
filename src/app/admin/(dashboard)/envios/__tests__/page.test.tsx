import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

const { mockFindMany } = vi.hoisted(() => ({ mockFindMany: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { envio: { findMany: mockFindMany } } }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));
vi.mock("@/components/admin/NuevoEnvioButton", () => ({ default: () => <div>NuevoEnvioButton</div> }));

import AdminEnviosPage from "../page";
import { formatearSoloFecha } from "@/lib/fecha-ar";

describe("AdminEnviosPage", () => {
  beforeEach(() => vi.clearAllMocks());

  it("muestra el estado vacío cuando no hay envíos", async () => {
    mockFindMany.mockResolvedValueOnce([]);
    render(await AdminEnviosPage());
    expect(screen.getByText(/todavía no hay envíos/i)).toBeInTheDocument();
  });

  it("sin código, PI, contenedor ni fechas: muestra '—' y el estado por defecto", async () => {
    mockFindMany.mockResolvedValueOnce([
      { id: "e1", codigo: null, estado: "en_preparacion", numeroPI: null, numeroBL: null, tipoContenedor: null, numeroContenedor: null, fechaArriboEstimado: null, _count: { unidades: 0 } },
    ]);
    render(await AdminEnviosPage());
    expect(screen.getByText("Envío sin código")).toBeInTheDocument();
    expect(screen.getByText("En preparación")).toBeInTheDocument();
    expect(screen.getAllByText("—").length).toBe(4); // PI, contenedor, BL, ETA
    expect(screen.getByText("0")).toBeInTheDocument();
  });

  it("muestra código (con link), estado, PI, contenedor, BL, ETA y cantidad de unidades", async () => {
    mockFindMany.mockResolvedValueOnce([
      {
        id: "e2",
        codigo: "ENV-002",
        estado: "en_transito",
        numeroPI: "26103001",
        numeroBL: "SZFC26100517",
        tipoContenedor: "40HQ",
        numeroContenedor: "MSCU1234567",
        fechaArriboEstimado: new Date("2026-06-01T12:00:00.000Z"),
        _count: { unidades: 2 },
      },
      { id: "e3", codigo: null, estado: "raro", numeroPI: "PI-9", numeroBL: null, tipoContenedor: "40HQ", numeroContenedor: null, fechaArriboEstimado: null, _count: { unidades: 1 } },
    ]);
    render(await AdminEnviosPage());
    expect(screen.getByRole("link", { name: "ENV-002" })).toHaveAttribute("href", "/admin/envios/e2");
    expect(screen.getByText("En tránsito")).toBeInTheDocument();
    expect(screen.getByText("26103001")).toBeInTheDocument();
    expect(screen.getByText("40HQ · MSCU1234567")).toBeInTheDocument();
    expect(screen.getByText("SZFC26100517")).toBeInTheDocument();
    expect(screen.getByText(formatearSoloFecha(new Date("2026-06-01T12:00:00.000Z")))).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    // Sin código: se nombra por la PI; un estado desconocido se muestra tal cual.
    expect(screen.getByRole("link", { name: "PI PI-9" })).toHaveAttribute("href", "/admin/envios/e3");
    expect(screen.getByText("raro")).toBeInTheDocument();
    expect(mockFindMany).toHaveBeenCalledWith({ orderBy: { createdAt: "desc" }, include: { _count: { select: { unidades: true } } } });
  });
});
