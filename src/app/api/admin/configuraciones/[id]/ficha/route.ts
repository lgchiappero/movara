import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { fichaPedidoSchema } from "@/lib/validators/casa";

// Ficha de un pedido: el mismo formato que la ficha de una unidad.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = fichaPedidoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Datos inválidos", details: parsed.error.issues }, { status: 400 });
  }
  try {
    const existe = await db.configuracionPedido.findUnique({ where: { id }, select: { id: true } });
    if (!existe) return NextResponse.json({ error: "Pedido no encontrado" }, { status: 404 });
    await db.configuracionPedido.update({ where: { id }, data: { ficha: parsed.data.ficha } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[admin/configuraciones/:id/ficha PATCH]", err);
    return NextResponse.json({ error: "Error al guardar la ficha" }, { status: 500 });
  }
}
