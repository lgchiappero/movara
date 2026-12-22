import { test, expect } from "@playwright/test";
import { loginAsAdmin } from "./helpers/login";
import { esperarQuieto } from "./helpers/esperar-quieto";

// Ficha de la casa: buscar una unidad por cualquier característica y usar su
// configuración para un pedido nuevo sin modificar la unidad.
test.describe("Ficha de la casa", () => {
  let clienteId: string;
  let unidadId: string;
  let pedidoId: string | null = null;

  test.afterEach(async ({ page }) => {
    if (pedidoId) await page.request.delete(`/api/admin/configuraciones/${pedidoId}`);
    if (unidadId) await page.request.delete(`/api/admin/unidades/${unidadId}`);
    if (clienteId) await page.request.delete(`/api/admin/clientes/${clienteId}`);
  });

  test("busco 'blanco' o '8912' y aparece; desde la unidad creo un pedido, lo cambio y la unidad queda igual", async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
    const sufijo = Date.now();
    const nombre = `Cliente E2E Ficha ${sufijo}`;
    clienteId = (await (await page.request.post("/api/admin/clientes", { data: { nombre, dni: null, cuit: null, domicilio: null, email: null, telefono: null, notas: null } })).json()).id;
    const unidad = await page.request.post("/api/admin/unidades", { data: { clienteId, modelo: "Flex 38" } });
    expect(unidad.ok()).toBeTruthy();
    unidadId = (await unidad.json()).id;

    const ficha = await page.request.patch(`/api/admin/unidades/${unidadId}/ficha`, {
      data: {
        estadoComercial: "disponible",
        materiales: { piso: "spc-8912" },
        upgrades: ["piso-spc"],
        ficha: {
          modeloFabrica: { valor: "HS-09" },
          exterior: { colorPaneles: { valor: "Blanco" }, colorMarcos: { valor: "Negro" } },
          piso: { tipo: { valor: "SPC 4 mm" }, color: { valor: "Madera clara", codigo: "8912" } },
          cocina: { forma: "L", colorMuebles: { valor: "Beige", aConfirmar: true }, colorMesada: { valor: "Clara", aConfirmar: true } },
          notas: `e2e ${sufijo}`,
        },
      },
    });
    expect(ficha.ok()).toBeTruthy();
    expect((await ficha.json()).codigoConfiguracion).toBe("F38-BLA-NEG-SPC8912-L");
    const numeroUnidad = (await (await page.request.get(`/api/admin/unidades/${unidadId}`)).json()).unidad.numeroUnidad as string;

    // Buscador: "blanco", "8912" y una frase sin tildes la encuentran.
    for (const q of ["blanco", "8912", `cocina en l ${sufijo}`]) {
      await page.goto(`/admin/unidades?q=${encodeURIComponent(q)}`);
      await esperarQuieto(page);
      await expect(page.getByRole("row").filter({ hasText: numeroUnidad })).toContainText("F38-BLA-NEG-SPC8912-L");
    }
    await page.goto(`/admin/unidades?q=${encodeURIComponent(`gris ${sufijo}`)}`);
    await expect(page.getByText("Ninguna unidad coincide con los filtros.")).toBeVisible();

    // Desde la unidad: pedido nuevo para el cliente, con la misma configuración.
    await page.goto(`/admin/unidades/${unidadId}`);
    await esperarQuieto(page);
    await expect(page.getByLabel("Color de paneles", { exact: true })).toHaveValue("Blanco");
    await page.getByLabel("Cliente del pedido").selectOption({ label: nombre });
    await page.getByRole("button", { name: "Usar esta configuración para un pedido nuevo" }).click();
    await page.waitForURL(/\/admin\/configuraciones\/[^/]+$/);
    pedidoId = page.url().split("/").pop()!;
    await esperarQuieto(page);
    await expect(page.getByLabel("Color de paneles", { exact: true })).toHaveValue("Blanco");
    await expect(page.getByLabel("Color de piso — código")).toHaveValue("8912");

    // Cambio un detalle en el pedido.
    await page.getByLabel("Color de paneles", { exact: true }).fill("Verde");
    const guardado = page.waitForResponse((r) => r.url().includes(`/api/admin/configuraciones/${pedidoId}/ficha`) && r.request().method() === "PATCH");
    await page.getByRole("button", { name: "Guardar ficha" }).click();
    expect((await guardado).status()).toBe(200);
    await page.reload();
    await expect(page.getByLabel("Color de paneles", { exact: true })).toHaveValue("Verde");

    // La unidad queda igual.
    await page.goto(`/admin/unidades/${unidadId}`);
    await esperarQuieto(page);
    await expect(page.getByLabel("Color de paneles", { exact: true })).toHaveValue("Blanco");
    await expect(page.getByText("F38-BLA-NEG-SPC8912-L")).toBeVisible();
  });
});
