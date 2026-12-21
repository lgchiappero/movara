import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getSignedUrl, BUCKET_MOVARA } from "@/lib/admin/storage";
import { SECCIONES_ENVIO } from "@/lib/envios/constantes";
import EnvioDetailForm from "@/components/admin/EnvioDetailForm";
import DocumentosPorSeccion, { type DocumentoSeccionConUrl } from "@/components/admin/DocumentosPorSeccion";
import AgregarUnidadSelector from "@/components/admin/AgregarUnidadSelector";
import UnidadEnvioRow from "@/components/admin/UnidadEnvioRow";
import EliminarEnvioButton from "@/components/admin/EliminarEnvioButton";
import CostosLogisticaSection from "@/components/admin/logistica/CostosLogisticaSection";
import { COSTO_INCLUDE, serializeCosto } from "@/lib/cobranza/logistica";
import { getAdminUser } from "@/lib/admin/current-user";
import { nombreEnvio } from "@/lib/envios/codigo-envio";
import { estadoEnvioColors, etiquetaEstadoEnvio, type EstadoEnvio } from "@/lib/envios/constantes";
import { isAdmin } from "@/lib/admin/roles";

export const dynamic = "force-dynamic";

export default async function EnvioDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [envio, unidadesDisponibles] = await Promise.all([
    db.envio.findUnique({
      where: { id },
      include: {
        unidades: { orderBy: { createdAt: "desc" }, include: { cliente: { select: { nombre: true } } } },
        documentos: { orderBy: { createdAt: "desc" } },
        costosLogistica: { include: COSTO_INCLUDE, orderBy: { fecha: "desc" } },
      },
    }),
    db.unidad.findMany({
      where: { envioId: null },
      select: { id: true, numeroUnidad: true, numeroFabrica: true, cliente: { select: { nombre: true } } },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  if (!envio) notFound();

  const session = await getAdminUser();

  const documentosConUrl: DocumentoSeccionConUrl[] = await Promise.all(
    envio.documentos.map(async (d) => ({
      id: d.id,
      seccion: d.seccion,
      nombre: d.nombre,
      descripcion: d.descripcion,
      subidoPor: d.subidoPor,
      createdAt: d.createdAt.toISOString(),
      signedUrl: await getSignedUrl(BUCKET_MOVARA, d.url),
    }))
  );

  const costosLogistica = await Promise.all(
    envio.costosLogistica.map(async (c) => {
      const row = serializeCosto({ ...c, envio: { numeroPI: envio.numeroPI, numeroContenedor: envio.numeroContenedor } });
      return c.comprobanteUrl ? { ...row, comprobanteSignedUrl: await getSignedUrl(BUCKET_MOVARA, c.comprobanteUrl) } : row;
    })
  );

  return (
    <div className="max-w-3xl mx-auto px-6 py-12 space-y-6">
      <Link href="/admin/envios" className="text-sm text-stone-500 hover:text-stone-700">
        ← Volver a la lista
      </Link>

      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sage-500 text-xs font-bold uppercase tracking-widest mb-1">
            Panel MOVARA
          </p>
          <h1 className="text-2xl font-bold text-[#2F2F2F]">
            {envio.codigo || envio.numeroPI ? `Envío ${nombreEnvio(envio)}` : nombreEnvio(envio)}
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-stone-500">
            <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${estadoEnvioColors[envio.estado as EstadoEnvio] ?? "bg-stone-100 text-stone-600"}`}>
              {etiquetaEstadoEnvio(envio.estado)}
            </span>
            {envio.numeroPI && <span>PI {envio.numeroPI}</span>}
            {envio.proveedor && <span>· {envio.proveedor}</span>}
          </p>
        </div>
        {session && isAdmin(session.rol) && (
          <EliminarEnvioButton id={id} cantidadUnidades={envio.unidades.length} />
        )}
      </div>

      <EnvioDetailForm
        id={id}
        cantidadUnidades={envio.unidades.length}
        initial={{
          estado: envio.estado,
          proveedor: envio.proveedor,
          tipoContenedor: envio.tipoContenedor,
          puertoOrigen: envio.puertoOrigen,
          numeroPI: envio.numeroPI,
          numeroBL: envio.numeroBL,
          numeroContenedor: envio.numeroContenedor,
          fechaEmbarque: envio.fechaEmbarque?.toISOString() ?? null,
          fechaArriboEstimado: envio.fechaArriboEstimado?.toISOString() ?? null,
          fechaArribo: envio.fechaArribo?.toISOString() ?? null,
          costoPI: envio.costoPI,
          costoFlete: envio.costoFlete,
          costoSeguro: envio.costoSeguro,
          costoAduana: envio.costoAduana,
          costoOtrosInternacional: envio.costoOtrosInternacional,
          notas: envio.notas,
        }}
      />

      <div className="bg-white rounded-2xl border border-[#E5E5E5] p-5 space-y-4">
        <h2 className="text-sm font-bold uppercase tracking-widest text-sage-600">
          Unidades en este envío ({envio.unidades.length})
        </h2>

        <AgregarUnidadSelector
          envioId={id}
          unidadesDisponibles={unidadesDisponibles.map((u) => ({
            id: u.id,
            numeroUnidad: u.numeroUnidad,
            numeroFabrica: u.numeroFabrica,
            clienteNombre: u.cliente.nombre,
          }))}
        />

        {envio.unidades.length === 0 ? (
          <p className="text-sm text-stone-400">Todavía no hay unidades asignadas a este envío.</p>
        ) : (
          <div className="space-y-1.5">
            {envio.unidades.map((u) => (
              <UnidadEnvioRow
                key={u.id}
                unidad={{
                  id: u.id,
                  numeroUnidad: u.numeroUnidad,
                  numeroFabrica: u.numeroFabrica,
                  color: u.color,
                  clienteNombre: u.cliente.nombre,
                  modelo: u.modelo,
                  estadoFabricacion: u.estadoFabricacion,
                }}
              />
            ))}
          </div>
        )}
      </div>

      <CostosLogisticaSection
        envio={{
          id: envio.id,
          numeroPI: envio.numeroPI,
          numeroContenedor: envio.numeroContenedor,
          cantidadUnidades: envio.unidades.length,
        }}
        costos={costosLogistica}
        rol={session?.rol ?? "vendedor"}
      />

      <div>
        <h2 className="text-sm font-bold uppercase tracking-widest text-sage-600 mb-4">
          Documentos del envío
        </h2>
        <DocumentosPorSeccion
          uploadUrl={`/api/admin/envios/${id}/documentos`}
          subida={{ destino: "envios", entidadId: id }}
          secciones={SECCIONES_ENVIO}
          documentos={documentosConUrl}
          puedeEliminar={!!session && isAdmin(session.rol)}
        />
      </div>
    </div>
  );
}
