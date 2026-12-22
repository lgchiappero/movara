import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const m = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), exito: vi.fn(), error: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: m.refresh, push: m.push }) }));
vi.mock("@/components/admin/Toast", () => ({ useToast: () => ({ showSuccess: m.exito, showError: m.error }) }));

import FichaCasaForm from "../FichaCasaForm";
import UsarConfiguracionPedido from "../UsarConfiguracionPedido";

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.clearAllMocks();
  fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ ok: true }) }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());
const body = () => JSON.parse(fetchMock.mock.calls.at(-1)![1].body);

const FICHA = {
  modeloFabrica: { valor: "HS-09" },
  exterior: { colorPaneles: { valor: "Blanco" }, colorMarcos: { valor: "Negro" } },
  piso: { color: { valor: "Madera clara", codigo: "8912" } },
  aberturas: { ventanas: [{ cantidad: 8, anchoMm: 930, altoMm: 930 }] },
  aCompletar: ["fotos"],
};

describe("FichaCasaForm", () => {
  it("unidad: muestra la ficha y guarda ficha, materiales, extras y estado comercial", async () => {
    render(
      <FichaCasaForm
        endpoint="/api/admin/unidades/u1/ficha"
        modo="unidad"
        initial={{ ficha: FICHA, materiales: { piso: "spc-8912", exterior: null }, upgrades: ["piso-spc"], estadoComercial: "disponible" }}
      />,
    );
    expect(screen.getByLabelText("Color de paneles")).toHaveValue("Blanco");
    expect(screen.getByLabelText("Color de piso — código")).toHaveValue("8912");
    expect(screen.getByLabelText("Piso")).toHaveValue("spc-8912");

    await userEvent.selectOptions(screen.getByLabelText("Estado comercial"), "reservada");
    await userEvent.selectOptions(screen.getByLabelText("Forma"), "L");
    await userEvent.click(screen.getByLabelText("Color de mesada — a confirmar"));
    await userEvent.type(screen.getByLabelText("Color de mesada"), "Clara");
    await userEvent.selectOptions(screen.getByLabelText("Galería"), "si");
    await userEvent.click(screen.getByLabelText("Bañera", { selector: "input[type=checkbox]" }));
    await userEvent.click(screen.getByRole("button", { name: "+ Agregar ventanas" }));
    await userEvent.clear(screen.getByLabelText("A completar"));
    await userEvent.type(screen.getByLabelText("A completar"), "fotos, cielorraso");
    await userEvent.click(screen.getByRole("button", { name: "Guardar ficha" }));
    await waitFor(() => expect(m.exito).toHaveBeenCalled());

    const b = body();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/admin/unidades/u1/ficha");
    expect(b.estadoComercial).toBe("reservada");
    expect(b.materiales).toEqual({ piso: "spc-8912", exterior: null });
    expect(b.upgrades).toEqual(expect.arrayContaining(["piso-spc", "banera"]));
    expect(b.ficha.cocina).toMatchObject({ forma: "L", colorMesada: { valor: "Clara", aConfirmar: true } });
    expect(b.ficha.extras.galeria).toBe(true);
    expect(b.ficha.aberturas.ventanas).toHaveLength(2);
    expect(b.ficha.aCompletar).toEqual(["fotos", "cielorraso"]);
    expect(m.refresh).toHaveBeenCalled();
  });

  it("pedido: solo manda la ficha; quitar ventana, números y opciones vacías", async () => {
    render(<FichaCasaForm endpoint="/api/admin/configuraciones/p1/ficha" modo="pedido" initial={{ ficha: FICHA }} />);
    expect(screen.queryByLabelText("Estado comercial")).toBeNull();
    expect(screen.queryByLabelText("Piso")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Quitar ventana" }));
    await userEvent.type(screen.getByLabelText("Aislación de techo"), "PU");
    const aislacion = screen.getByText("Aislación").parentElement!;
    await userEvent.type(within(aislacion).getAllByLabelText("mm")[0], "75");
    await userEvent.type(screen.getByLabelText("Palancas hidráulicas"), "4");
    await userEvent.selectOptions(screen.getByLabelText("Amoblamiento"), "2");
    await userEvent.selectOptions(screen.getByLabelText("Inodoro"), "inteligente");
    await userEvent.selectOptions(screen.getByLabelText("Balcón"), "lateral");
    await userEvent.selectOptions(screen.getByLabelText("Revestimiento"), "panel_labrado");
    await userEvent.selectOptions(screen.getByLabelText("Alacena"), "no");
    await userEvent.click(screen.getByRole("button", { name: "Guardar ficha" }));
    await waitFor(() => expect(m.exito).toHaveBeenCalled());
    const b = body();
    expect(Object.keys(b)).toEqual(["ficha"]);
    expect(b.ficha.aberturas.ventanas).toEqual([]);
    expect(b.ficha.aislacion.techo).toEqual({ material: "PU", espesorMm: 75 });
    expect(b.ficha.equipamiento.palancasHidraulicas).toBe(4);
    expect(b.ficha.bano).toMatchObject({ amoblamiento: 2, inodoro: "inteligente" });
    expect(b.ficha.extras.balcon).toBe("lateral");
    expect(b.ficha.exterior.revestimiento).toBe("panel_labrado");
    expect(b.ficha.cocina.alacena).toBe(false);
  });

  it("vendedor: no puede elegir 'vendida'; con una vendida, solo puede dejarla vendida", () => {
    const { unmount } = render(<FichaCasaForm endpoint="/x" modo="unidad" initial={{ ficha: {}, estadoComercial: "disponible" }} />);
    expect(screen.getByRole("option", { name: "Vendida" })).toBeDisabled();
    expect(screen.getByRole("option", { name: "Reservada" })).toBeEnabled();
    expect(screen.getByText(/lo hace un administrador/)).toBeInTheDocument();
    unmount();
    render(<FichaCasaForm endpoint="/x" modo="unidad" initial={{ ficha: {}, estadoComercial: "vendida" }} />);
    expect(screen.getByRole("option", { name: "Disponible" })).toBeDisabled();
    expect(screen.getByRole("option", { name: "Reservada" })).toBeDisabled();
    expect(screen.getByRole("option", { name: "Vendida" })).toBeEnabled();
  });

  it("administrador: todas las opciones habilitadas", () => {
    render(<FichaCasaForm endpoint="/x" modo="unidad" esAdmin initial={{ ficha: {}, estadoComercial: "vendida" }} />);
    for (const n of ["Disponible", "Reservada", "Vendida"]) expect(screen.getByRole("option", { name: n })).toBeEnabled();
    expect(screen.queryByText(/lo hace un administrador/)).toBeNull();
  });

  it("error del servidor con detalle; error de red", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({ error: "Datos inválidos", details: [{ path: ["ficha", "bano"], message: "Muy grande" }] }) });
    render(<FichaCasaForm endpoint="/x" modo="pedido" initial={{ ficha: {} }} />);
    await userEvent.click(screen.getByRole("button", { name: "Guardar ficha" }));
    await waitFor(() => expect(m.error).toHaveBeenCalledWith("Datos inválidos: ficha.bano — Muy grande"));
    fetchMock.mockRejectedValueOnce(new Error("red"));
    await userEvent.click(screen.getByRole("button", { name: "Guardar ficha" }));
    await waitFor(() => expect(m.error).toHaveBeenCalledWith("No pudimos guardar la ficha. Probá de nuevo."));
    expect(m.refresh).not.toHaveBeenCalled();
  });
});

describe("UsarConfiguracionPedido", () => {
  const CLIENTES = [{ id: "c9", nombre: "Ana Pérez" }];
  it("elige el cliente, crea el pedido y abre su detalle", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, id: "p50" }) });
    render(<UsarConfiguracionPedido unidadId="u2357" clientes={CLIENTES} />);
    const boton = screen.getByRole("button", { name: "Usar esta configuración para un pedido nuevo" });
    expect(boton).toBeDisabled();
    await userEvent.selectOptions(screen.getByLabelText("Cliente del pedido"), "c9");
    await userEvent.click(boton);
    await waitFor(() => expect(m.push).toHaveBeenCalledWith("/admin/configuraciones/p50"));
    expect(fetchMock.mock.calls[0][0]).toBe("/api/admin/unidades/u2357/pedido");
    expect(body()).toEqual({ clienteId: "c9" });
  });
  it("errores: del servidor y de red", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({ error: "Cliente no encontrado" }) }).mockRejectedValueOnce(new Error("red"));
    render(<UsarConfiguracionPedido unidadId="u1" clientes={CLIENTES} />);
    await userEvent.selectOptions(screen.getByLabelText("Cliente del pedido"), "c9");
    await userEvent.click(screen.getByRole("button", { name: "Usar esta configuración para un pedido nuevo" }));
    await waitFor(() => expect(m.error).toHaveBeenCalledWith("Cliente no encontrado"));
    await userEvent.click(screen.getByRole("button", { name: "Usar esta configuración para un pedido nuevo" }));
    await waitFor(() => expect(m.error).toHaveBeenCalledWith("No pudimos crear el pedido. Probá de nuevo."));
    expect(m.push).not.toHaveBeenCalled();
  });
});
