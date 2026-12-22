import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAdminUser } from "@/lib/admin/current-user";
import { isAdmin } from "@/lib/admin/roles";
import { parametrosSchema } from "@/lib/costos/parametros";
import { obtenerParametros } from "@/lib/costos/envio-db";

// Parámetros de costos y precios. Solo administrador: además del chequeo de
// acá, /api/admin/costos está en las rutas solo-admin (src/lib/admin/roles.ts).
async function soloAdmin() {
  const sesion = await getAdminUser();
  if (!sesion) return { error: NextResponse.json({ error: "Sesión inválida" }, { status: 401 }) };
  if (!isAdmin(sesion.rol)) return { error: NextResponse.json({ error: "Solo un administrador puede ver o cambiar los costos" }, { status: 403 }) };
  return { sesion };
}

export async function GET() {
  const r = await soloAdmin();
  if (r.error) return r.error;
  return NextResponse.json({ ok: true, parametros: await obtenerParametros(db) });
}

export async function PATCH(req: NextRequest) {
  const r = await soloAdmin();
  if (r.error) return r.error;
  const parsed = parametrosSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Datos inválidos", details: parsed.error.issues }, { status: 400 });
  }
  try {
    const { tipoCambioFecha, ...resto } = parsed.data;
    const data = {
      ...resto,
      tipoCambioFecha: tipoCambioFecha ? new Date(`${tipoCambioFecha}T00:00:00.000Z`) : null,
      actualizadoPor: r.sesion.email,
    };
    await db.parametrosCostos.upsert({ where: { id: "unico" }, create: { id: "unico", ...data }, update: data });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[admin/costos/parametros PATCH]", err);
    return NextResponse.json({ error: "Error al guardar los parámetros" }, { status: 500 });
  }
}
