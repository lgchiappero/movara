import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { mockRefresh } = vi.hoisted(() => ({ mockRefresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: mockRefresh }) }));

import { ToastProvider } from "@/components/admin/Toast";
import ParametrosCostosForm from "../ParametrosCostosForm";
import { PARAMETROS_POR_DEFECTO } from "@/lib/costos/parametros";

const fetchMock = vi.fn();

function renderizar() {
  const user = userEvent.setup();
  render(
    <ToastProvider>
      <ParametrosCostosForm initial={PARAMETROS_POR_DEFECTO} />
    </ToastProvider>,
  );
  return { user };
}
const enviado = () => JSON.parse(fetchMock.mock.calls[0][1].body);

describe("ParametrosCostosForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", fetchMock);
  });

  it("muestra las tasas en %, el TC y los estimados; guarda como fracción", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const { user } = renderizar();
    const iva = screen.getByLabelText("IVA de venta");
    expect(iva).toHaveValue("10.5");
    expect(screen.getByLabelText("Margen objetivo (sobre el costo)")).toHaveValue("35");
    expect(screen.getByLabelText("Flete marítimo")).toHaveValue("8750");
    expect(screen.getByLabelText("Flex 38")).toHaveValue("26000");
    expect(screen.getByLabelText("Flex 18")).toHaveValue("");
    await user.clear(iva);
    await user.type(iva, "21");
    await user.clear(screen.getByLabelText("Margen objetivo (sobre el costo)"));
    await user.type(screen.getByLabelText("Margen objetivo (sobre el costo)"), "40,5");
    await user.type(screen.getByLabelText("Instalación (por casa)"), "1200");
    await user.click(screen.getByLabelText("IIBB sobre la venta — a confirmar"));
    await user.click(screen.getByLabelText("Margen objetivo (sobre el costo) — a confirmar"));
    await user.click(screen.getByRole("button", { name: "Guardar parámetros" }));
    expect(fetchMock).toHaveBeenCalledWith("/api/admin/costos/parametros", expect.objectContaining({ method: "PATCH" }));
    const body = enviado();
    expect(body.ivaVenta).toBeCloseTo(0.21);
    expect(body.margenObjetivo).toBeCloseTo(0.405);
    expect(body.estimadosUnidad).toEqual({ otros: 5, instalacion: 1200 });
    expect(body.precioBaseModelos).toEqual({ "Flex 38": 26000 });
    expect(body.aConfirmar.sort()).toEqual(["margenObjetivo", "tasaEstadistica"]);
    expect(body.tipoCambioReferencia).toBe(1645);
    expect(body.tipoCambioFecha).toBe("2026-12-17");
    expect(body.tipoCambioFuente).toBe("BNA venta oficial (cierre)");
    expect(await screen.findByText("Guardado correctamente")).toBeInTheDocument();
    expect(mockRefresh).toHaveBeenCalled();
  });

  it("error de validación: muestra el campo; error sin detalle; falla de red", async () => {
    const { user } = renderizar();
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: "Datos inválidos", details: [{ path: ["ivaVenta"] }] }), { status: 400 }));
    await user.click(screen.getByRole("button", { name: "Guardar parámetros" }));
    expect(await screen.findByText("Datos inválidos: ivaVenta")).toBeInTheDocument();
    fetchMock.mockResolvedValueOnce(new Response("no json", { status: 500 }));
    await user.click(screen.getByRole("button", { name: "Guardar parámetros" }));
    expect(await screen.findByText("No pudimos guardar.")).toBeInTheDocument();
    fetchMock.mockRejectedValueOnce(new Error("red"));
    await user.click(screen.getByRole("button", { name: "Guardar parámetros" }));
    expect(await screen.findByText("No pudimos guardar. Probá de nuevo.")).toBeInTheDocument();
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it("fecha y fuente del tipo de cambio: se muestran, se editan y vacías se guardan como null", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const { user } = renderizar();
    expect(screen.getByLabelText("Fecha del tipo de cambio")).toHaveValue("2026-12-17");
    expect(screen.getByLabelText("Fuente del tipo de cambio")).toHaveValue("BNA venta oficial (cierre)");
    await user.clear(screen.getByLabelText("Fecha del tipo de cambio"));
    await user.clear(screen.getByLabelText("Fuente del tipo de cambio"));
    await user.click(screen.getByRole("button", { name: "Guardar parámetros" }));
    expect(enviado()).toMatchObject({ tipoCambioFecha: null, tipoCambioFuente: null });
  });

  it("una tasa vacía se guarda como 0 y el TC se edita", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const { user } = renderizar();
    await user.clear(screen.getByLabelText("IIBB sobre la venta"));
    await user.clear(screen.getByLabelText(/Tipo de cambio de referencia/));
    await user.type(screen.getByLabelText(/Tipo de cambio de referencia/), "1500");
    await user.clear(screen.getByLabelText("Seguro"));
    await user.click(screen.getByRole("button", { name: "Guardar parámetros" }));
    const body = enviado();
    expect(body.iibbVenta).toBe(0);
    expect(body.tipoCambioReferencia).toBe(1500);
    expect(body.estimadosEnvio).not.toHaveProperty("seguro");
  });
});
