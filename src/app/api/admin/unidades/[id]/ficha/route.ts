import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { fichaUnidadSchema } from "@/lib/validators/casa";
import { guardarDerivadosUnidad } from "@/lib/casa/derivados-db";

// Ficha y configuración de la unidad: materiales y extras (claves del
// configurador), ficha técnica y estado comercial. La ven y la editan los dos
// roles: no tiene costos ni precios.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = fichaUnidadSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Datos inválidos", details: parsed.error.issues }, { status: 400 });
  }
  const { materiales, upgrades, ficha, estadoComercial } = parsed.data;
  try {
    const resultado = await db.$transaction(async (tx) => {
      const existe = await tx.unidad.findUnique({ where: { id }, select: { id: true } });
      if (!existe) return null;
      await tx.unidad.update({ where: { id }, data: { materiales, upgrades, ficha, estadoComercial } });
      return guardarDerivadosUnidad(tx, id);
    });
    if (!resultado) return NextResponse.json({ error: "Unidad no encontrada" }, { status: 404 });
    return NextResponse.json({ ok: true, codigoConfiguracion: resultado.codigoConfiguracion });
  } catch (err) {
    console.error("[admin/unidades/:id/ficha PATCH]", err);
    return NextResponse.json({ error: "Error al guardar la ficha" }, { status: 500 });
  }
}
