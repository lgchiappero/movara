import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import CostoPrecioTabla, { type FilaCostoPrecio } from "../CostoPrecioTabla";
import type { ResultadoUnidad } from "@/lib/costos/calculo";

const resultado = (over: Partial<ResultadoUnidad> = {}): ResultadoUnidad => ({
  unidadId: "u1",
  fob: 7000,
  participacionFob: 0.5,
  partes: [
    { tipo: "fob_mercaderia", recuperable: false, certeza: "real", usd: 7000, lineaId: "c1" },
    { tipo: "flete_maritimo", recuperable: false, certeza: "cotizado", usd: 3850, lineaId: "c2" },
    { tipo: "derecho_importacion", recuperable: false, certeza: "estimado", usd: 1400, lineaId: null },
    { tipo: "iva_servicios", recuperable: true, certeza: "cotizado", usd: 300, lineaId: "c3" },
    { tipo: "iva_servicios", recuperable: true, certeza: "real", usd: 10, lineaId: "c4" },
  ],
  noRecuperable: 16144.15,
  recuperable: 2800,
  total: 18944.15,
  porCerteza: { estimado: 2000, cotizado: 6000, real: 10944.15 },
  precioMinimo: 18500,
  precioObjetivo: 24975,
  conPrecioLista: { precio: 26390, ganancia: 6663.5, margen: 0.4127 },
  conPrecioPactado: null,
  ...over,
});

const fila = (over: Partial<FilaCostoPrecio> = {}): FilaCostoPrecio => ({
  resultado: resultado(),
  nombre: "2056",
  precioLista: { base: 26000, baseDeParametro: true, extras: [{ nombre: "Piso SPC 4 mm", precio: 390 }], total: 26390 },
  ...over,
});

describe("CostoPrecioTabla", () => {
  it("una fila por casa: no recuperable, ganancia contra lista, extras del precio y el aviso de solo administrador", () => {
    render(<CostoPrecioTabla filas={[fila()]} />);
    expect(screen.getByRole("region", { name: "Costo y precio por casa" })).toBeInTheDocument();
    expect(screen.getByText("Solo administrador")).toBeInTheDocument();
    const f = within(screen.getByTestId("costo-u1"));
    expect(f.getByTestId("no-recuperable")).toHaveTextContent("USD 16.144");
    expect(f.getByTestId("ganancia-lista")).toHaveTextContent("USD 6.664");
    expect(f.getByTestId("ganancia-lista")).toHaveTextContent("margen 41,3 %");
    expect(f.getByText("USD 26.390")).toBeInTheDocument();
    expect(f.getByText("Base USD 26.000 + Piso SPC 4 mm USD 390")).toBeInTheDocument();
    expect(f.getByText("Sin precio pactado")).toBeInTheDocument();
  });

  it("detalle por tipo: suma partes del mismo tipo, recuperable o no, y sus certezas", () => {
    render(<CostoPrecioTabla filas={[fila()]} titulo="Costo de esta casa" tipoCambio="USD 1 = $ 1.645 · BNA venta oficial (cierre) · 17/12/2026" />);
    expect(screen.getByText(/Pesos sin tipo de cambio propio: USD 1 = \$ 1\.645 · BNA venta oficial \(cierre\) · 17\/12\/2026/)).toBeInTheDocument();
    expect(screen.getByText("Costo de esta casa")).toBeInTheDocument();
    const detalle = within(screen.getByText(/Detalle por tipo de costo · 2056/).closest("details")!);
    const iva = detalle.getByText("IVA de servicios").closest("tr")!;
    expect(iva).toHaveTextContent("USD 310");
    expect(iva).toHaveTextContent("Recuperable");
    expect(iva).toHaveTextContent("Cotizado");
    expect(iva).toHaveTextContent("Real");
    expect(detalle.getByText("Derecho de importación").closest("tr")).toHaveTextContent("No recuperable");
  });

  it("con precio pactado; sin precio de lista ni margen: guiones", () => {
    render(
      <CostoPrecioTabla
        filas={[
          fila({
            resultado: resultado({ conPrecioLista: null, conPrecioPactado: { precio: 25000, ganancia: 5400, margen: null } }),
            precioLista: null,
          }),
        ]}
      />,
    );
    const f = within(screen.getByTestId("costo-u1"));
    expect(f.getByTestId("ganancia-lista")).toHaveTextContent("—");
    expect(f.getByText(/a USD 25.000 · margen 0 %/)).toBeInTheDocument();
  });

  it("precio de lista sin extras: no muestra el desglose", () => {
    render(<CostoPrecioTabla filas={[fila({ precioLista: { base: 26000, baseDeParametro: true, extras: [], total: 26000 } })]} />);
    expect(screen.queryByText(/^Base USD/)).not.toBeInTheDocument();
  });
});
