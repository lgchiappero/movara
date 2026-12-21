import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const m = vi.hoisted(() => ({ refresh: vi.fn(), exito: vi.fn(), error: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: m.refresh }) }));
vi.mock("@/components/admin/Toast", () => ({ useToast: () => ({ showSuccess: m.exito, showError: m.error }) }));

import EnvioDetailForm from "../EnvioDetailForm";

const INICIAL = {
  estado: "en_preparacion",
  proveedor: "Heshi",
  tipoContenedor: "40HQ",
  puertoOrigen: "Tianjin",
  numeroPI: "26103001",
  numeroBL: null,
  numeroContenedor: null,
  fechaEmbarque: null,
  fechaArriboEstimado: null,
  fechaArribo: null,
  costoPI: 50000,
  costoFlete: null,
  costoSeguro: null,
  costoAduana: null,
  costoOtrosInternacional: null,
  notas: null,
};

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.clearAllMocks();
  fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ ok: true }) }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const costo = () => screen.getByLabelText("Costo logístico por unidad");

describe("EnvioDetailForm", () => {
  it("muestra los datos nuevos y el costo por unidad se recalcula al cargar costos (sin la PI)", async () => {
    render(<EnvioDetailForm id="e2" initial={INICIAL} cantidadUnidades={2} />);
    expect(screen.getByLabelText("Estado")).toHaveValue("en_preparacion");
    expect(screen.getByLabelText("Proveedor")).toHaveValue("Heshi");
    expect(screen.getByLabelText("Tipo de contenedor")).toHaveValue("40HQ");
    expect(screen.getByLabelText("Puerto de origen")).toHaveValue("Tianjin");
    expect(costo()).toHaveTextContent("se calcula cuando cargues flete");

    await userEvent.type(screen.getByLabelText("Flete (USD)"), "4200");
    await userEvent.type(screen.getByLabelText("Despacho / aduana (USD)"), "1800");
    expect(costo()).toHaveTextContent("Costo logístico por unidad: USD 3.000,00 (USD 6.000,00 ÷ 2 unidades; sin la PI)");
  });

  it("sin unidades lo avisa; con una sola dice 'unidad'", () => {
    const { rerender } = render(<EnvioDetailForm id="e2" initial={{ ...INICIAL, costoFlete: 1000 }} cantidadUnidades={0} />);
    expect(costo()).toHaveTextContent("sin unidades asignadas todavía");
    rerender(<EnvioDetailForm id="e3" initial={{ ...INICIAL, costoFlete: 1000 }} cantidadUnidades={1} />);
    expect(costo()).toHaveTextContent("USD 1.000,00 (USD 1.000,00 ÷ 1 unidad; sin la PI)");
  });

  it("guarda con estado, proveedor, tipo de contenedor y puerto; vacíos van en null", async () => {
    render(<EnvioDetailForm id="e2" initial={{ ...INICIAL, estado: "valor-viejo" }} cantidadUnidades={2} />);
    expect(screen.getByLabelText("Estado")).toHaveValue("en_preparacion"); // un estado desconocido arranca en el primero
    await userEvent.selectOptions(screen.getByLabelText("Estado"), "embarcado");
    await userEvent.clear(screen.getByLabelText("Puerto de origen"));
    await userEvent.type(screen.getByLabelText("N° BL"), "SZFC1");
    await userEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(m.exito).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/admin/envios/e2");
    expect(JSON.parse(init.body)).toMatchObject({
      estado: "embarcado",
      proveedor: "Heshi",
      tipoContenedor: "40HQ",
      puertoOrigen: null,
      numeroPI: "26103001",
      numeroBL: "SZFC1",
      costoPI: 50000,
      costoFlete: null,
    });
    expect(m.refresh).toHaveBeenCalled();
  });

  it("error del servidor: lo muestra y no refresca", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({ error: "Datos inválidos" }) });
    render(<EnvioDetailForm id="e2" initial={INICIAL} cantidadUnidades={2} />);
    await userEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(m.error).toHaveBeenCalledWith("Datos inválidos"));
    expect(m.refresh).not.toHaveBeenCalled();
  });
});
