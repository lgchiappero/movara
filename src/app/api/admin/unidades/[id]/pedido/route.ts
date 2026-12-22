import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { pedidoDesdeUnidadSchema } from "@/lib/validators/casa";
import { generateNumeroConsulta } from "@/lib/pedido/numero-consulta";
import { recalcularEstadoCliente } from "@/lib/clientes/servicio";
import { configuracionDeUnidad, modeloPedidoDeUnidad } from "@/lib/casa/configuracion";

/** "Usar esta configuración para un pedido nuevo": crea un pedido manual
 * nuevo, editable, para el cliente elegido, con la misma configuración
 * (modelo, materiales, extras y ficha) que la unidad. La unidad no se toca:
 * el pedido guarda una copia. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = pedidoDesdeUnidadSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Datos inválidos", details: parsed.error.issues }, { status: 400 });
  }
  try {
    const [unidad, cliente] = await Promise.all([
      db.unidad.findUnique({
        where: { id },
        select: { numeroUnidad: true, numeroFabrica: true, modelo: true, codigoConfiguracion: true, materiales: true, upgrades: true, ficha: true },
      }),
      db.cliente.findUnique({ where: { id: parsed.data.clienteId } }),
    ]);
    if (!unidad) return NextResponse.json({ error: "Unidad no encontrada" }, { status: 404 });
    if (!cliente) return NextResponse.json({ error: "Cliente no encontrado" }, { status: 404 });

    const c = configuracionDeUnidad(unidad);
    const origen = [unidad.numeroUnidad, unidad.numeroFabrica && `Nº de fábrica ${unidad.numeroFabrica}`, unidad.codigoConfiguracion]
      .filter(Boolean)
      .join(" · ");
    const pedido = await db.$transaction(async (tx) => {
      const numeroConsulta = await generateNumeroConsulta(tx);
      const creado = await tx.configuracionPedido.create({
        data: {
          numeroConsulta,
          clienteId: cliente.id,
          clienteNombre: cliente.nombre,
          clienteEmail: cliente.email,
          clienteWhatsapp: cliente.telefono,
          tipoCliente: cliente.tipoCliente,
          razonSocial: cliente.razonSocial,
          nombreContacto: cliente.nombreContacto,
          provincia: cliente.provincia,
          localidad: cliente.localidad,
          modelo: modeloPedidoDeUnidad(unidad.modelo),
          materiales: c.materiales as Prisma.InputJsonValue,
          upgrades: c.upgrades,
          ficha: c.ficha as Prisma.InputJsonValue,
          notasConfiguracion: `Configuración copiada de la unidad ${origen}.`,
        },
      });
      await recalcularEstadoCliente(tx, cliente.id);
      return creado;
    });
    return NextResponse.json({ ok: true, id: pedido.id, numeroConsulta: pedido.numeroConsulta }, { status: 201 });
  } catch (err) {
    console.error("[admin/unidades/:id/pedido POST]", err);
    return NextResponse.json({ error: "Error al crear el pedido" }, { status: 500 });
  }
}
