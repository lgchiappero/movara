import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAdminUser } from "@/lib/admin/current-user";
import { crearAcuerdoSchema } from "@/lib/validators/cobranza";

export async function POST(req: NextRequest) {
  const session = await getAdminUser();
  if (!session) {
    return NextResponse.json({ error: "Sesión inválida" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  if (!body) {
    return NextResponse.json({ error: "Body inválido" }, { status: 400 });
  }

  const parsed = crearAcuerdoSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Datos inválidos" }, { status: 400 });
  }
  const data = parsed.data;

  if (data.envioId) {
    const envio = await db.envio.findUnique({ where: { id: data.envioId }, select: { id: true } });
    if (!envio) return NextResponse.json({ error: "Envío no encontrado" }, { status: 404 });
  } else {
    const unidad = await db.unidad.findUnique({ where: { id: data.unidadId }, select: { id: true } });
    if (!unidad) {
      return NextResponse.json({ error: "Unidad no encontrada" }, { status: 404 });
    }
  }

  // Una unidad tiene UN solo plan de pago con el cliente — define cómo va
  // a pagar la unidad completa. (Pagos a proveedores sí pueden ser varios
  // por unidad: uno por proveedor/concepto.) Se valida acá y no con un
  // índice único porque Prisma no soporta índices parciales (tipo='cobro')
  // y la base podría tener acuerdos de cobro múltiples previos.
  if (data.tipo === "cobro") {
    const existente = await db.acuerdoPago.findFirst({
      where: { unidadId: data.unidadId, tipo: "cobro" },
      select: { id: true },
    });
    if (existente) {
      return NextResponse.json(
        { error: "Esta unidad ya tiene un plan de pago. Registrá los pagos sobre ese plan.", acuerdoId: existente.id },
        { status: 409 }
      );
    }
  }

  const acuerdo = await db.acuerdoPago.create({
    data: {
      unidadId: data.unidadId ?? null,
      envioId: data.envioId ?? null,
      tipo: data.tipo,
      concepto: data.concepto,
      descripcion: data.descripcion ?? null,
      contraparte: data.contraparte,
      moneda: data.moneda,
      totalAcordado: data.totalAcordado,
      notas: data.notas ?? null,
      registradoPor: session.email,
      cuotas: {
        create: data.cuotas.map((c) => ({
          descripcion: c.descripcion,
          importe: c.importe,
          vencimiento: c.vencimiento ? new Date(c.vencimiento) : null,
        })),
      },
    },
    select: { id: true },
  });

  return NextResponse.json({ ok: true, id: acuerdo.id }, { status: 201 });
}
