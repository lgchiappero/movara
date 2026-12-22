import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { PARAMETROS_POR_DEFECTO } from "@/lib/costos/parametros";

const { mockGetAdminUser, mockObtener, mockNotFound } = vi.hoisted(() => ({
  mockGetAdminUser: vi.fn(),
  mockObtener: vi.fn(),
  mockNotFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));
vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("@/lib/admin/current-user", () => ({ getAdminUser: mockGetAdminUser }));
vi.mock("next/navigation", () => ({ notFound: mockNotFound }));
vi.mock("@/lib/costos/envio-db", () => ({ obtenerParametros: mockObtener }));
vi.mock("@/components/admin/costos/ParametrosCostosForm", () => ({
  default: ({ initial }: { initial: { margenObjetivo: number } }) => <div>ParametrosCostosForm margen={initial.margenObjetivo}</div>,
}));

import CostosParametrosPage from "../page";

describe("/admin/costos", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockObtener.mockResolvedValue(PARAMETROS_POR_DEFECTO);
  });
  it("admin: muestra el formulario con los parámetros guardados", async () => {
    mockGetAdminUser.mockResolvedValue({ id: "a1", nombre: "A", email: "a@x.com", rol: "admin" });
    render(await CostosParametrosPage());
    expect(screen.getByText("Parámetros de costos y precios")).toBeInTheDocument();
    expect(screen.getByText("ParametrosCostosForm margen=0.35")).toBeInTheDocument();
  });
  it("vendedor o sin sesión: notFound, sin leer los parámetros", async () => {
    for (const sesion of [{ id: "v1", nombre: "V", email: "v@x.com", rol: "vendedor" }, null]) {
      mockGetAdminUser.mockResolvedValueOnce(sesion);
      await expect(CostosParametrosPage()).rejects.toThrow("NEXT_NOT_FOUND");
    }
    expect(mockObtener).not.toHaveBeenCalled();
  });
});
