import { test, expect, type Page } from "@playwright/test";
import { loginAsAdmin } from "./helpers/login";

const VACIO = {
  estado: "en_preparacion",
  proveedor: null,
  tipoContenedor: null,
  puertoOrigen: null,
  numeroPI: null,
  numeroBL: null,
  numeroContenedor: null,
  fechaEmbarque: null,
  fechaArriboEstimado: null,
  fechaArribo: null,
  costoPI: null,
  costoFlete: null,
  costoSeguro: null,
  costoAduana: null,
  costoOtrosInternacional: null,
  notas: null,
};

async function cargarYGuardar(page: Page, valores: { pi: string; bl: string; contenedor: string }) {
  await page.getByLabel("N° PI").fill(valores.pi);
  await page.getByLabel("N° BL").fill(valores.bl);
  await page.getByLabel("N° Contenedor").fill(valores.contenedor);

  const respuesta = page.waitForResponse(
    (r) => r.url().includes("/api/admin/envios/") && r.request().method() === "PATCH"
  );
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  expect((await respuesta).status()).toBe(200);
  await expect(page.getByText("Guardado correctamente")).toBeVisible();
}

async function verificarPersistencia(page: Page, valores: { pi: string; bl: string; contenedor: string }) {
  await page.reload();
  await expect(page.getByLabel("N° PI")).toHaveValue(valores.pi);
  await expect(page.getByLabel("N° BL")).toHaveValue(valores.bl);
  await expect(page.getByLabel("N° Contenedor")).toHaveValue(valores.contenedor);
  // El título es el código del envío (ENV-00N); la PI va debajo.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Envío ENV-\d{3,}$/);
  await expect(page.getByText(`PI ${valores.pi}`, { exact: true })).toBeVisible();
}

test.describe("Envíos — PI, BL y contenedor persisten", () => {
  let envioId: string;

  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
    const res = await page.request.post("/api/admin/envios");
    expect(res.ok()).toBeTruthy();
    envioId = (await res.json()).id;
  });

  test.afterEach(async ({ page }) => {
    await page.request.delete(`/api/admin/envios/${envioId}`);
  });

  test("envío nuevo: cargar PI, BL y contenedor, guardar y recargar", async ({ page }) => {
    const valores = { pi: `PI-E2E-${Date.now()}`, bl: "BL-E2E-456", contenedor: "MSCU1234567" };
    await page.goto(`/admin/envios/${envioId}`);
    await cargarYGuardar(page, valores);
    await verificarPersistencia(page, valores);
  });

  test("envío con fechas, costos y notas ya cargados: PI, BL y contenedor también persisten", async ({ page }) => {
    const prev = await page.request.patch(`/api/admin/envios/${envioId}`, {
      data: {
        ...VACIO,
        numeroPI: "PI-ANTERIOR",
        fechaEmbarque: "2026-09-01",
        fechaArriboEstimado: "2026-10-15",
        costoPI: 18500.5,
        costoFlete: 3200,
        notas: "Envío con datos previos",
      },
    });
    expect(prev.ok()).toBeTruthy();

    const valores = { pi: `PI-E2E-${Date.now()}`, bl: "BL-E2E-999", contenedor: "TGHU7654321" };
    await page.goto(`/admin/envios/${envioId}`);
    await expect(page.getByLabel("N° PI")).toHaveValue("PI-ANTERIOR");
    await cargarYGuardar(page, valores);
    await verificarPersistencia(page, valores);

    // El resto de los datos no se pierde al guardar.
    await expect(page.getByLabel("Fecha embarque")).toHaveValue("2026-09-01");
    await expect(page.getByLabel("Costo PI (USD)")).toHaveValue("18500.5");
    await expect(page.getByLabel("Notas")).toHaveValue("Envío con datos previos");
  });
});

test.describe("Envíos — código, unidades con Nº de fábrica y color, costo por unidad", () => {
  const unidades: string[] = [];
  const envios: string[] = [];
  let clienteId: string;

  test.afterEach(async ({ page }) => {
    for (const id of unidades.splice(0)) await page.request.delete(`/api/admin/unidades/${id}`);
    for (const id of envios.splice(0)) await page.request.delete(`/api/admin/envios/${id}`);
    if (clienteId) await page.request.delete(`/api/admin/clientes/${clienteId}`);
  });

  test("cada envío muestra solo sus unidades; la columna Envío del listado lleva al envío", async ({ page }) => {
    await loginAsAdmin(page);
    const sufijo = Date.now();
    const cliente = await page.request.post("/api/admin/clientes", {
      data: { nombre: `Cliente E2E Envíos ${sufijo}`, dni: null, cuit: null, domicilio: null, email: null, telefono: null, notas: null },
    });
    clienteId = (await cliente.json()).id;

    // Dos envíos con código correlativo.
    const creados = [];
    for (let i = 0; i < 2; i++) {
      const res = await page.request.post("/api/admin/envios");
      expect(res.status()).toBe(201);
      const json = await res.json();
      expect(json.codigo).toMatch(/^ENV-\d{3,}$/);
      envios.push(json.id);
      creados.push(json);
    }
    const [envioA, envioB] = creados;
    const pi = `PI-E2E-${sufijo}`;
    expect(
      (
        await page.request.patch(`/api/admin/envios/${envioA.id}`, {
          data: { ...VACIO, estado: "en_preparacion", proveedor: "Heshi", tipoContenedor: "40HQ", puertoOrigen: "Tianjin", numeroPI: pi, costoFlete: 4000, costoAduana: 2000 },
        })
      ).ok(),
    ).toBeTruthy();

    // A: dos unidades (2056 y 2357); B: una (9999).
    const crearUnidad = async (envioId: string, numeroFabrica: string, color: string) => {
      const res = await page.request.post("/api/admin/unidades", { data: { clienteId, envioId, modelo: "Flex 38" } });
      expect(res.ok()).toBeTruthy();
      const { id } = await res.json();
      unidades.push(id);
      const patch = await page.request.patch(`/api/admin/unidades/${id}`, {
        data: {
          clienteId, envioId, numeroFabrica, color, modelo: "Flex 38", configuracion: null, precioCliente: null,
          estadoFabricacion: "pendiente", provinciaDestino: null, localidadDestino: null, direccionEntrega: null,
          costoTransporteNacional: null, costoGrua: null, fechaEntregaEstimada: null, fechaEntrega: null,
          garantiaActivada: false, garantiaInicio: null, notas: null,
        },
      });
      expect(patch.ok()).toBeTruthy();
      return id;
    };
    const u2056 = await crearUnidad(envioA.id, "2056", "Grafito");
    await crearUnidad(envioA.id, "2357", "Arena");
    await crearUnidad(envioB.id, "9999", "Blanco");

    // Detalle del envío A: código, estado, PI; solo sus 2 unidades, con Nº de fábrica y color; costo por unidad.
    await page.goto(`/admin/envios/${envioA.id}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Envío ${envioA.codigo}`);
    await expect(page.getByText(`PI ${pi}`, { exact: true })).toBeVisible();
    await expect(page.getByText("Unidades en este envío (2)")).toBeVisible();
    await expect(page.getByText("Nº fábrica 2056")).toBeVisible();
    await expect(page.getByText("Color Grafito")).toBeVisible();
    await expect(page.getByText("Nº fábrica 2357")).toBeVisible();
    await expect(page.getByText("Nº fábrica 9999")).toHaveCount(0);
    await expect(page.getByLabel("Costo logístico por unidad")).toContainText("USD 3.000,00 (USD 6.000,00 ÷ 2 unidades; sin la PI)");

    // Detalle del envío B: solo la suya.
    await page.goto(`/admin/envios/${envioB.id}`);
    await expect(page.getByText("Unidades en este envío (1)")).toBeVisible();
    await expect(page.getByText("Nº fábrica 9999")).toBeVisible();
    await expect(page.getByText("Nº fábrica 2056")).toHaveCount(0);

    // Listado de envíos: código, estado, contenedor y cantidad de unidades.
    await page.goto("/admin/envios");
    const fila = page.getByRole("row").filter({ has: page.getByRole("link", { name: envioA.codigo, exact: true }) });
    await expect(fila).toContainText("En preparación");
    await expect(fila).toContainText("40HQ");
    await expect(fila.getByRole("cell").nth(6)).toHaveText("2");

    // Listado de unidades: la columna Envío es el código y lleva al envío.
    await page.goto(`/admin/unidades?envioId=${envioA.id}`);
    const link = page.getByRole("link", { name: envioA.codigo, exact: true }).first();
    await expect(link).toHaveAttribute("href", `/admin/envios/${envioA.id}`);

    // Detalle de la unidad: Nº de fábrica y color editables.
    await page.goto(`/admin/unidades/${u2056}`);
    await expect(page.getByLabel("Nº de fábrica")).toHaveValue("2056");
    await expect(page.getByLabel("Color", { exact: true })).toHaveValue("Grafito");
  });
});
