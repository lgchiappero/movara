import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { generateCodigoEnvio } from "@/lib/envios/codigo-envio";

// Todos los campos de Envio son opcionales — "Nuevo envío" crea un
// registro vacío de una sola vez (con su código correlativo "ENV-00N") y el
// resto se completa desde el detalle (mismo criterio que "Nuevo pedido
// manual"). Si dos altas simultáneas toman el mismo código, el índice único
// frena la segunda y se reintenta una vez.
export async function POST() {
  try {
    const crear = () =>
      db.$transaction(async (tx) => tx.envio.create({ data: { codigo: await generateCodigoEnvio(tx) } }));
    const envio = await crear().catch((err) => {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return crear();
      throw err;
    });
    return NextResponse.json({ ok: true, id: envio.id, codigo: envio.codigo }, { status: 201 });
  } catch (err) {
    console.error("[admin/envios POST]", err);
    return NextResponse.json({ error: "Error al crear el envío" }, { status: 500 });
  }
}
