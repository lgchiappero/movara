import { test, expect, type Page, type Locator } from "@playwright/test";
import { loginAsAdmin, loginAsVendedor } from "./helpers/login";

// Costos, pagos y documentos de un envío como ENV-002 (PI Heshi + cotización
// Gemmia): el admin ve costo no recuperable, ganancia y pagos por casa; el
// vendedor ve el precio de lista y el pactado, pero no costos, pagos,
// rentabilidad ni documentos financieros (en la vista y en la API).

const PDF_BYTES = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF");

function seccion(page: Page, titulo: string): Locator {
  return page.getByRole("heading", { name: titulo }).locator("xpath=ancestor::div[contains(@class,'bg-white')][1]");
}

test.describe("Costos y pagos del envío (ENV-002) y permisos del vendedor", () => {
  let envioId: string;
  let clienteId: string;
  const unidades: string[] = [];
  const costos: string[] = [];
  const documentos: string[] = [];
  let planId: string | null = null;
  const pagos: string[] = [];

  test.afterEach(async ({ page }) => {
    await loginAsAdmin(page);
    for (const id of pagos) await page.request.delete(`/api/admin/cobranza/acuerdos/${planId}/movimientos/${id}`);
    if (planId) await page.request.delete(`/api/admin/cobranza/acuerdos/${planId}`);
    for (const id of costos) await page.request.delete(`/api/admin/logistica/${id}`);
    for (const id of documentos) await page.request.delete(`/api/admin/envios/${envioId}/documentos/${id}`);
    for (const id of unidades) await page.request.delete(`/api/admin/unidades/${id}`);
    if (envioId) await page.request.delete(`/api/admin/envios/${envioId}`);
    if (clienteId) await page.request.delete(`/api/admin/clientes/${clienteId}`);
  });

  test("admin: no recuperable ≈ 16.144 y ganancia ≈ 6.663 por casa, pagado 15.200; vendedor: solo precios", async ({ page }) => {
    test.setTimeout(120_000);
    await loginAsAdmin(page);
    const sufijo = Date.now();
    const pi = `PI-E2E-COSTOS-${sufijo}`;

    envioId = (await (await page.request.post("/api/admin/envios")).json()).id;
    const patchEnvio = await page.request.patch(`/api/admin/envios/${envioId}`, {
      data: {
        estado: "en_preparacion", proveedor: "Heshi", tipoContenedor: "40HQ", puertoOrigen: "Tianjin", numeroPI: pi, numeroBL: null,
        numeroContenedor: null, fechaEmbarque: null, fechaArriboEstimado: null, fechaArribo: null, notas: null,
        naviera: "MSC", puertoDestino: "Zárate", depositoFiscal: "Cruma", diasTransito: 70, diasLibres: 16,
      },
    });
    expect(patchEnvio.ok()).toBeTruthy();
    clienteId = (await (await page.request.post("/api/admin/clientes", {
      data: { nombre: `Cliente E2E Costos ${sufijo}`, dni: null, cuit: null, domicilio: null, email: null, telefono: null, notas: null },
    })).json()).id;
    for (const piso of ["spc-8915", "spc-8912"]) {
      const u = await page.request.post("/api/admin/unidades", { data: { clienteId, envioId, modelo: "Flex 38" } });
      expect(u.ok()).toBeTruthy();
      const id = (await u.json()).id as string;
      unidades.push(id);
      expect((await page.request.patch(`/api/admin/unidades/${id}/ficha`, { data: { estadoComercial: "disponible", materiales: { piso }, upgrades: ["piso-spc"], ficha: {} } })).ok()).toBeTruthy();
    }
    const [u1, u2] = unidades;

    // ── Documentos de origen: la PI se sube por la UI con su tipo ───────────
    await page.goto(`/admin/envios/${envioId}`);
    const produccion = seccion(page, "04 — Producción");
    await produccion.locator('input[type="file"]').setInputFiles({ name: "PI Heshi.pdf", mimeType: "application/pdf", buffer: PDF_BYTES });
    await expect(produccion.getByLabel("Tipo de documento")).toHaveValue("");
    await produccion.getByLabel("Tipo de documento").selectOption("pi");
    const [subida] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === `/api/admin/envios/${envioId}/documentos`),
      produccion.getByRole("button", { name: "Subir archivo" }).click(),
    ]);
    expect(subida.status()).toBe(201);
    const docPi = (await subida.json()).id as string;
    documentos.push(docPi);
    await expect(produccion.getByText("PI Heshi.pdf", { exact: true })).toBeVisible();
    await expect(produccion.getByText("PI (Proforma Invoice)", { exact: true })).toBeVisible();
    const cot = await page.request.post(`/api/admin/envios/${envioId}/documentos`, {
      multipart: { seccion: "04_produccion", tipoDocumento: "cotizacion", file: { name: "Gemmia CMI-0042.pdf", mimeType: "application/pdf", buffer: PDF_BYTES } },
    });
    expect(cot.status()).toBe(201);
    const docCot = (await cot.json()).id as string;
    documentos.push(docCot);

    // ── Líneas de costo (las mismas de la carga inicial de ENV-002) ─────────
    const seguro = 103.05;
    const lineas: Record<string, string>[] = [
      { tipo: "fob_mercaderia", importe: "7000", asignarA: u1, documentoId: docPi, estado: "no_aplica" },
      { tipo: "fob_mercaderia", importe: "7000", asignarA: u2, documentoId: docPi, estado: "no_aplica" },
      { tipo: "flete_fabrica_puerto", importe: "800", prorratear: "true", documentoId: docPi, estado: "no_aplica" },
      { tipo: "extras_fabrica", importe: "200", asignarA: u1, documentoId: docPi, estado: "no_aplica" },
      { tipo: "extras_fabrica", importe: "200", asignarA: u2, documentoId: docPi, estado: "no_aplica" },
      ...([
        ["flete_maritimo", 7700, false],
        ["seguro", seguro, true],
        ["agencia_maritima", 900, true],
        ["terminal_puerto", 1400, true],
        ["deposito_fiscal", 1200, true],
        ["despacho_honorarios", 580, true],
      ] as const).flatMap(([tipo, importe, conIva]) => [
        { tipo, importe: String(importe), certeza: "cotizado", documentoId: docCot, estado: "no_aplica", prorratear: "true" },
        ...(conIva ? [{ tipo: "iva_servicios", importe: (Math.round(importe * 21) / 100).toFixed(2), certeza: "cotizado", documentoId: docCot, estado: "no_aplica", prorratear: "true" }] : []),
      ]),
      { tipo: "flete_interno", moneda: "ARS", importe: "2800000", certeza: "cotizado", documentoId: docCot, estado: "no_aplica", prorratear: "true" },
      { tipo: "iva_servicios", moneda: "ARS", importe: "588000", certeza: "cotizado", documentoId: docCot, estado: "no_aplica", prorratear: "true" },
    ];
    expect(lineas).toHaveLength(18);
    for (const l of lineas) {
      const res = await page.request.post("/api/admin/logistica", { multipart: { envioId, moneda: "USD", fecha: "2026-12-21", ...l } });
      expect(res.status(), JSON.stringify(l)).toBe(201);
      costos.push((await res.json()).id);
    }

    // ── Pago a Heshi: PI 30/70, las dos cuotas pagadas ──────────────────────
    const plan = await page.request.post("/api/admin/cobranza/acuerdos", {
      data: {
        tipo: "pago", envioId, concepto: "fabrica", descripcion: "PI Heshi", contraparte: "Heshi", moneda: "USD", totalAcordado: 15200,
        cuotas: [
          { descripcion: "Depósito 30%", importe: 4560, vencimiento: "2026-10-30" },
          { descripcion: "Saldo 70%", importe: 10640, vencimiento: "2026-12-22" },
        ],
      },
    });
    expect(plan.status()).toBe(201);
    planId = (await plan.json()).id;
    for (const [fecha, importe] of [["2026-10-30", 4560], ["2026-12-22", 10640]] as const) {
      const mov = await page.request.post(`/api/admin/cobranza/acuerdos/${planId}/movimientos`, {
        multipart: { fecha, importe: String(importe), modalidad: "otro" },
      });
      expect(mov.ok()).toBeTruthy();
      pagos.push((await mov.json()).id);
    }

    // ── Admin: costo y precio por casa, pagos del envío ─────────────────────
    await page.goto(`/admin/envios/${envioId}`);
    const tabla = page.getByRole("region", { name: "Costo y precio por casa" });
    await expect(tabla.getByText("Solo administrador")).toBeVisible();
    for (const id of unidades) {
      const fila = tabla.getByTestId(`costo-${id}`);
      await expect(fila.getByTestId("no-recuperable")).toHaveText("USD 16.144");
      await expect(fila.getByTestId("ganancia-lista")).toContainText(/USD 6\.66[34]/);
      await expect(fila).toContainText("USD 26.390");
    }
    const pagosEnvio = page.getByRole("region", { name: "Pagos del envío" });
    const usd = pagosEnvio.getByLabel("Totales en USD");
    await expect(usd.getByText("Pagado").locator("..")).toContainText("USD 15.200,00");
    await expect(usd.getByText("Pendiente").locator("..")).toContainText("USD 0,00");

    // ── Vendedor ────────────────────────────────────────────────────────────
    await loginAsVendedor(page);
    await page.goto(`/admin/envios/${envioId}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("region", { name: "Costo y precio por casa" })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Pagos del envío" })).toHaveCount(0);
    await expect(page.getByText("Costos del envío")).toHaveCount(0);
    await expect(page.getByText("PI Heshi.pdf")).toHaveCount(0);
    await expect(page.getByText("Gemmia CMI-0042.pdf")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText("16.144");

    await page.goto(`/admin/unidades/${u1}`);
    await expect(page.getByTestId("precio-lista")).toHaveText("USD 26.390,00");
    await expect(page.getByRole("region", { name: /Costo/ })).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText("6.663");

    // API: costos, pagos y parámetros → 403.
    expect((await page.request.get("/api/admin/costos/parametros", { failOnStatusCode: false })).status()).toBe(403);
    const planVendedor = await page.request.post("/api/admin/cobranza/acuerdos", {
      data: { tipo: "pago", envioId, concepto: "fabrica", contraparte: "X", moneda: "USD", totalAcordado: 1, cuotas: [{ descripcion: "1", importe: 1, vencimiento: null }] },
      failOnStatusCode: false,
    });
    expect(planVendedor.status()).toBe(403);
    const nuevoCosto = await page.request.post("/api/admin/logistica", {
      multipart: { envioId, tipo: "otros", moneda: "USD", importe: "1", fecha: "2026-12-21", estado: "pendiente" },
      failOnStatusCode: false,
    });
    expect(nuevoCosto.status()).toBe(403);
    const docFinanciero = await page.request.post(`/api/admin/envios/${envioId}/documentos`, {
      multipart: { seccion: "04_produccion", tipoDocumento: "factura", file: { name: "factura.pdf", mimeType: "application/pdf", buffer: PDF_BYTES } },
      failOnStatusCode: false,
    });
    expect(docFinanciero.status()).toBe(403);
    // /admin/costos: el proxy lo manda al panel.
    await page.goto("/admin/costos");
    await expect(page).toHaveURL(/\/admin$/);
  });
});
