import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAdminUser } from "@/lib/admin/current-user";
import { periodoEstaCerrado } from "@/lib/cobranza/periodo-cerrado";
import { leerCostoLogistica } from "@/lib/cobranza/costo-logistica-form";
import { archivoDelFormulario } from "@/lib/admin/subidas";
import { datosLineaCosto } from "@/lib/costos/linea-form";
import { obtenerParametros } from "@/lib/costos/envio-db";

/** Alta de un costo de logística internacional (por envío). Con
 * prorratear=true divide el importe entre las unidades del envío y guarda
 * un ProrrateoLogistica por unidad. */
export async function POST(req: NextRequest) {
  const session = await getAdminUser();
  if (!session) {
    return NextResponse.json({ error: "Sesión inválida" }, { status: 401 });
  }

  const form = await req.formData().catch(() => null);
  if (!form) {
    return NextResponse.json({ error: "Formulario inválido" }, { status: 400 });
  }
  const envioId = form.get("envioId");
  if (typeof envioId !== "string" || !envioId) {
    return NextResponse.json({ error: "Falta el envío" }, { status: 400 });
  }
  const leido = leerCostoLogistica(form);
  if (!leido.ok) {
    return NextResponse.json({ error: leido.error }, { status: leido.status });
  }
  const { data } = leido.value;

  const envio = await db.envio.findUnique({
    where: { id: envioId },
    select: { id: true, unidades: { select: { id: true }, orderBy: { createdAt: "asc" } }, documentos: { select: { id: true } } },
  });
  if (!envio) {
    return NextResponse.json({ error: "Envío no encontrado" }, { status: 404 });
  }
  const linea = datosLineaCosto(data, envio, (await obtenerParametros(db)).tipoCambioReferencia);
  if (!linea.ok) return NextResponse.json({ error: linea.error }, { status: linea.status });
  const { prorrateos, ...campos } = linea.value;

  const fecha = new Date(data.fecha);
  if (data.estado === "pagado" && (await periodoEstaCerrado(fecha))) {
    return NextResponse.json(
      { error: "Ese período ya está cerrado — no se pueden cargar pagos con esa fecha" },
      { status: 400 }
    );
  }

  const comprobante = await archivoDelFormulario(form, "comprobante", "logistica", envioId, "No pudimos subir el comprobante");
  if (!comprobante.ok) return NextResponse.json({ error: comprobante.error }, { status: comprobante.status });
  const comprobanteUrl = comprobante.value?.path ?? null;

  const costo = await db.costoLogistica.create({
    data: {
      envioId,
      ...campos,
      descripcion: data.descripcion ?? null,
      moneda: data.moneda,
      importe: data.importe,
      fecha,
      estado: data.estado,
      comprobanteUrl,
      notas: data.notas ?? null,
      registradoPor: session.email,
      ...(prorrateos.length ? { prorrateos: { create: prorrateos } } : {}),
    },
    select: { id: true },
  });

  return NextResponse.json({ ok: true, id: costo.id }, { status: 201 });
}
