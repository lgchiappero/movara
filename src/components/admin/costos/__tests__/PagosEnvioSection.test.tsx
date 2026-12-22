import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
const { mockEnviar } = vi.hoisted(() => ({ mockEnviar: vi.fn() }));
vi.mock("@/lib/admin/subida-cliente", async (orig) => ({ ...(await orig<object>()), enviarFormularioConArchivos: mockEnviar }));

import { ToastProvider } from "@/components/admin/Toast";
import PagosEnvioSection from "../PagosEnvioSection";
import type { AcuerdoConDetalle } from "@/lib/cobranza/types";

const mov = (id: string, importe: number, cuotaId: string, fecha: string) => ({
  id, fecha, importe, modalidad: "otro", cuotaId, comprobanteUrl: null, comprobanteSignedUrl: null, notas: null, registradoPor: "a@x.com",
});

const PI: AcuerdoConDetalle = {
  id: "a1", unidadId: null, envioId: "e2", envioCodigo: "ENV-002", unidadNumero: null, unidadModelo: null, unidadEstado: null,
  clienteId: null, clienteNombre: null, tipo: "pago", concepto: "fabrica", descripcion: "PI Heshi 26103001", contraparte: "Heshi",
  moneda: "USD", totalAcordado: 15200, notas: null, createdAt: "2026-10-20T00:00:00.000Z",
  cuotas: [
    { id: "q1", descripcion: "Depósito 30%", importe: 4560, vencimiento: "2026-10-30", estado: "pagado" },
    { id: "q2", descripcion: "Saldo 70%", importe: 10640, vencimiento: "2026-12-22", estado: "pagado" },
  ],
  movimientos: [mov("m1", 4560, "q1", "2026-10-30"), mov("m2", 10640, "q2", "2026-12-22")],
} as unknown as AcuerdoConDetalle;

function renderizar(planes: AcuerdoConDetalle[]) {
  const user = userEvent.setup();
  render(
    <ToastProvider>
      <PagosEnvioSection envio={{ id: "e2", nombre: "ENV-002" }} planes={planes} rol="admin" />
    </ToastProvider>,
  );
  return { user };
}

describe("PagosEnvioSection", () => {
  it("sin planes: lo indica y ofrece cargar el primero", () => {
    renderizar([]);
    expect(screen.getByText(/Todavía no hay pagos del envío cargados/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nuevo pago del envío" })).toBeInTheDocument();
  });

  it("PI 30/70 pagada: total 15.200, pagado 15.200, pendiente 0; cada moneda por separado", () => {
    const enArs = { ...PI, id: "a2", moneda: "ARS", totalAcordado: 1000, cuotas: [], movimientos: [] } as AcuerdoConDetalle;
    renderizar([PI, enArs]);
    const usd = within(screen.getByLabelText("Totales en USD"));
    expect(usd.getByText("Total").nextElementSibling).toHaveTextContent("USD 15.200,00");
    expect(usd.getByText("Pagado").nextElementSibling).toHaveTextContent("USD 15.200,00");
    expect(usd.getByText("Pendiente").nextElementSibling).toHaveTextContent("USD 0,00");
    const ars = within(screen.getByLabelText("Totales en ARS"));
    expect(ars.getByText("Pendiente").nextElementSibling).toHaveTextContent("ARS 1.000,00");
    expect(screen.getAllByText("PI Heshi 26103001").length).toBeGreaterThan(0);
  });

  it("depósito con fecha a confirmar: marca 'a confirmar' en el pago y el editor lo trae tildado; destildarlo lo confirma", async () => {
    mockEnviar.mockResolvedValue({ ok: true, json: { ok: true } });
    const conDeposito = {
      ...PI,
      cuotas: [{ ...PI.cuotas[0], vencimiento: null }, PI.cuotas[1]],
      movimientos: [{ ...mov("m1", 4560, "q1", "2026-11-25"), fechaAConfirmar: true }, mov("m2", 10640, "q2", "2026-12-22")],
    } as AcuerdoConDetalle;
    const { user } = renderizar([conDeposito]);
    expect(screen.getAllByText("a confirmar")).toHaveLength(1);
    const fila = screen.getByText("a confirmar").closest("tr")!;
    await user.click(within(fila).getByRole("button", { name: "Editar" }));
    const casilla = screen.getByRole("checkbox", { name: /Fecha a confirmar/ });
    expect(casilla).toBeChecked();
    await user.clear(screen.getByLabelText("Fecha"));
    await user.type(screen.getByLabelText("Fecha"), "2026-11-28");
    await user.click(casilla);
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    const { form, url } = mockEnviar.mock.calls.at(-1)![0] as { form: FormData; url: string };
    expect(url).toBe("/api/admin/cobranza/acuerdos/a1/movimientos/m1");
    expect(form.get("fecha")).toBe("2026-11-28");
    expect(form.get("fechaAConfirmar")).toBeNull();
  });

  it("'Nuevo pago del envío' abre el formulario del plan para el envío (sin elegir casa)", async () => {
    const { user } = renderizar([]);
    await user.click(screen.getByRole("button", { name: "Nuevo pago del envío" }));
    expect(screen.getByRole("heading", { name: "Nuevo pago a proveedor" })).toBeInTheDocument();
    expect(screen.getByText(/el pago cubre todas sus casas/).textContent).toMatch(/Envío: ENV-002/);
    expect(screen.queryByLabelText(/^Unidad/)).not.toBeInTheDocument();
  });
});
