import { describe, it, expect, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { generateCodigoEnvio, nombreEnvio, etiquetaEnvioOpcion } from "./codigo-envio";

function tx(codigos: (string | null)[]) {
  const findMany = vi.fn(async () => codigos.map((codigo) => ({ codigo })));
  return { tx: { envio: { findMany } } as unknown as Prisma.TransactionClient, findMany };
}

describe("generateCodigoEnvio", () => {
  it("arranca en ENV-001", async () => {
    expect(await generateCodigoEnvio(tx([]).tx)).toBe("ENV-001");
  });
  it("sigue del mayor, aunque haya huecos o códigos raros", async () => {
    const t = tx(["ENV-001", "ENV-007", "ENV-abc", "ENV-002"]);
    expect(await generateCodigoEnvio(t.tx)).toBe("ENV-008");
    expect(t.findMany).toHaveBeenCalledWith({ where: { codigo: { startsWith: "ENV-" } }, select: { codigo: true } });
  });
  it("pasa de 999 sin cortar", async () => {
    expect(await generateCodigoEnvio(tx(["ENV-999"]).tx)).toBe("ENV-1000");
  });
});

describe("etiquetaEnvioOpcion", () => {
  it("código con PI, código solo, PI sola o el final del id", () => {
    expect(etiquetaEnvioOpcion({ id: "x", codigo: "ENV-002", numeroPI: "26103001" })).toBe("ENV-002 · PI 26103001");
    expect(etiquetaEnvioOpcion({ id: "x", codigo: "ENV-003", numeroPI: null })).toBe("ENV-003");
    expect(etiquetaEnvioOpcion({ id: "x", numeroPI: "PI-001" })).toBe("PI-001");
    expect(etiquetaEnvioOpcion({ id: "abcdef123456", codigo: null, numeroPI: null })).toBe("Envío 123456");
  });
});

describe("nombreEnvio", () => {
  it("código, si no la PI, si no un texto", () => {
    expect(nombreEnvio({ codigo: "ENV-002", numeroPI: "26103001" })).toBe("ENV-002");
    expect(nombreEnvio({ codigo: null, numeroPI: "26103001" })).toBe("PI 26103001");
    expect(nombreEnvio({ codigo: null, numeroPI: null })).toBe("Envío sin código");
  });
});
