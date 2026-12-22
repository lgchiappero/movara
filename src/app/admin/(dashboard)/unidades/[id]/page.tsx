import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getSignedUrl, BUCKET_MOVARA } from "@/lib/admin/storage";
import { SECCIONES_UNIDAD, SECCIONES_ENVIO } from "@/lib/envios/constantes";
import { nombreEnvio } from "@/lib/envios/codigo-envio";
import { costoLogisticoPorUnidad } from "@/lib/envios/costos-envio";
import UnidadDetailForm from "@/components/admin/UnidadDetailForm";
import DocumentosPorSeccion, { type DocumentoSeccionConUrl } from "@/components/admin/DocumentosPorSeccion";
import PlanesUnidadSection from "@/components/admin/planes/PlanesUnidadSection";
import LogisticaUnidadReferencia from "@/components/admin/logistica/LogisticaUnidadReferencia";
import { COSTO_INCLUDE, serializeCosto } from "@/lib/cobranza/logistica";
import { conComprobantesFirmados } from "@/lib/cobranza/attach-signed-urls";
import UnidadTimeline from "@/components/admin/UnidadTimeline";
import EliminarUnidadButton from "@/components/admin/EliminarUnidadButton";
import { serializeAcuerdo } from "@/lib/cobranza/serialize";
import { resumirMovimientos, RESUMEN_COBRANZA_VACIO } from "@/lib/cobranza/resumen-unidad";
import { calcularPasos, accionesPasoActual, type DatosTimelineUnidad } from "@/lib/envios/timeline";
import { getAdminUser } from "@/lib/admin/current-user";
import { isAdmin } from "@/lib/admin/roles";
import ReciboUnidadSection from "@/components/admin/recibos/ReciboUnidadSection";
import FichaCasaForm from "@/components/admin/casa/FichaCasaForm";
import UsarConfiguracionPedido from "@/components/admin/casa/UsarConfiguracionPedido";
import { leerFicha } from "@/lib/casa/ficha";
import { COLOR_ESTADO_COMERCIAL, etiquetaEstadoComercial, leerMateriales, type EstadoComercial } from "@/lib/casa/configuracion";
import CostoPrecioTabla from "@/components/admin/costos/CostoPrecioTabla";
import { costosDelEnvio, obtenerParametros } from "@/lib/costos/envio-db";
import { precioListaCasa } from "@/lib/costos/precio-lista";
import { formatearUsd } from "@/lib/envios/costos-envio";
import { configuracionDeUnidad } from "@/lib/casa/configuracion";
import { puedeVerDocumento, tiposDocumentoPermitidos } from "@/lib/documentos/tipos";
import { textoTipoCambio } from "@/lib/costos/parametros";

export const dynamic = "force-dynamic";

export default async function UnidadDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const unidad = await db.unidad.findUnique({
    where: { id },
    include: {
      cliente: { select: { id: true, nombre: true } },
      envio: {
        select: {
          id: true,
          codigo: true,
          numeroPI: true,
          numeroContenedor: true,
          fechaEmbarque: true,
          documentos: { orderBy: { createdAt: "desc" } },
          costosLogistica: { include: { prorrateos: COSTO_INCLUDE.prorrateos }, orderBy: { fecha: "desc" } },
        },
      },
      documentos: { orderBy: { createdAt: "desc" } },
      recibos: {
        where: { estado: { not: "anulado" } },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { id: true, numeroRecibo: true, estado: true, fechaEntrega: true, confirmadoAt: true, pdfPath: true },
      },
    },
  });

  if (!unidad) notFound();
  const reciboConPdf = unidad.recibos[0] ?? null;
  // El PDF de un recibo confirmado no se puede eliminar (lo bloquea también
  // la ruta DELETE). El path del PDF no viaja al componente del recibo.
  const pdfReciboConfirmado = reciboConPdf?.estado === "confirmado" ? reciboConPdf.pdfPath : null;
  const reciboVigente = reciboConPdf
    ? {
        id: reciboConPdf.id,
        numeroRecibo: reciboConPdf.numeroRecibo,
        estado: reciboConPdf.estado,
        fechaEntrega: reciboConPdf.fechaEntrega,
        confirmadoAt: reciboConPdf.confirmadoAt,
      }
    : null;

  // Rol primero: los documentos financieros, los pagos y los costos ni se
  // consultan ni se firman para un vendedor.
  const session = await getAdminUser();
  const esAdminUnidad = !!session && isAdmin(session.rol);
  const [clientes, envios, documentosUnidadConUrl, documentosEnvioConUrl, acuerdosRaw] = await Promise.all([
    db.cliente.findMany({ orderBy: { nombre: "asc" }, select: { id: true, nombre: true } }),
    db.envio.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        codigo: true,
        numeroPI: true,
        numeroContenedor: true,
        fechaArriboEstimado: true,
        costoFlete: true,
        costoSeguro: true,
        costoAduana: true,
        costoOtrosInternacional: true,
        _count: { select: { unidades: true } },
      },
    }),
    Promise.all(
      unidad.documentos.filter((d) => puedeVerDocumento(esAdminUnidad, "unidad", d)).map(async (d): Promise<DocumentoSeccionConUrl> => ({
        id: d.id,
        seccion: d.seccion,
        nombre: d.nombre,
        descripcion: d.descripcion,
        tipoDocumento: d.tipoDocumento,
        subidoPor: d.subidoPor,
        createdAt: d.createdAt.toISOString(),
        signedUrl: await getSignedUrl(BUCKET_MOVARA, d.url),
        noEliminable:
          pdfReciboConfirmado && d.url === pdfReciboConfirmado && reciboConPdf
            ? `Recibo ${reciboConPdf.numeroRecibo} confirmado — no se puede eliminar`
            : null,
      }))
    ),
    unidad.envio
      ? Promise.all(
          unidad.envio.documentos.filter((d) => puedeVerDocumento(esAdminUnidad, "envio", d)).map(async (d): Promise<DocumentoSeccionConUrl> => ({
            id: d.id,
            seccion: d.seccion,
            nombre: d.nombre,
            descripcion: d.descripcion,
            subidoPor: d.subidoPor,
            createdAt: d.createdAt.toISOString(),
            signedUrl: await getSignedUrl(BUCKET_MOVARA, d.url),
          }))
        )
      : Promise.resolve([]),
    db.acuerdoPago.findMany({
      // Cobros y pagos: solo administrador (al vendedor no se le consultan).
      where: esAdminUnidad ? { unidadId: id } : { id: "__ninguno__" },
      include: {
        unidad: {
          select: {
            numeroUnidad: true,
            modelo: true,
            estadoFabricacion: true,
            cliente: { select: { id: true, nombre: true } },
          },
        },
        cuotas: { orderBy: { vencimiento: "asc" } },
        movimientos: { orderBy: { fecha: "desc" } },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const acuerdos = await conComprobantesFirmados(acuerdosRaw.map(serializeAcuerdo));
  const parametrosCosto = await obtenerParametros(db);
  const precioLista = precioListaCasa({ modelo: unidad.modelo, ...configuracionDeUnidad(unidad) }, parametrosCosto);
  // Costos y precios mínimos: solo administrador (al vendedor no se le calculan).
  const costosEnvio = esAdminUnidad && unidad.envioId ? await costosDelEnvio(db, unidad.envioId) : null;
  const resultadoCosto = costosEnvio?.resultado.unidades.find((r) => r.unidadId === id) ?? null;
  const filaCosto = resultadoCosto
    ? { resultado: resultadoCosto, nombre: unidad.numeroUnidad ?? "Esta casa", precioLista: costosEnvio!.preciosLista.get(id) ?? null }
    : null;

  // Primer cobro y primer pago a fábrica, desde los movimientos reales de
  // los acuerdos de esta unidad (misma lógica que las grillas).
  const resumenCobranza =
    resumirMovimientos(
      acuerdosRaw.flatMap((a) =>
        a.movimientos.map((m) => ({
          fecha: m.fecha,
          importe: m.importe,
          acuerdo: { unidadId: id, tipo: a.tipo, moneda: a.moneda, concepto: a.concepto },
        }))
      )
    ).get(id) ?? RESUMEN_COBRANZA_VACIO;

  const datosTimeline: DatosTimelineUnidad = {
    clienteId: unidad.clienteId,
    modelo: unidad.modelo,
    precioCliente: unidad.precioCliente,
    estadoFabricacion: unidad.estadoFabricacion,
    createdAt: unidad.createdAt,
    fechaEntrega: unidad.fechaEntrega,
    fechaEmbarque: unidad.envio?.fechaEmbarque ?? null,
    primerCobroFecha: resumenCobranza.primerCobroFecha,
    primerPagoFabricaFecha: resumenCobranza.primerPagoFabricaFecha,
  };
  const pasosTimeline = calcularPasos(datosTimeline);
  const accionActual = accionesPasoActual(datosTimeline);

  return (
    <div className="max-w-3xl mx-auto px-6 py-12 space-y-6">
      <Link href="/admin/unidades" className="text-sm text-stone-500 hover:text-stone-700">
        ← Volver a la lista
      </Link>

      <div className="flex items-center justify-between">
        <div>
          <p className="text-sage-500 text-xs font-bold uppercase tracking-widest mb-1">
            Panel MOVARA
          </p>
          <h1 className="text-2xl font-bold text-[#2F2F2F]">{unidad.numeroUnidad ?? "Unidad sin número"}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-stone-500">
            <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${COLOR_ESTADO_COMERCIAL[unidad.estadoComercial as EstadoComercial] ?? "bg-stone-100 text-stone-600"}`}>
              {etiquetaEstadoComercial(unidad.estadoComercial)}
            </span>
            {unidad.numeroFabrica && <span>Nº de fábrica {unidad.numeroFabrica}</span>}
            {unidad.codigoConfiguracion && (
              <span className="font-mono text-xs text-[#2F2F2F]" title="Código de configuración">
                {unidad.codigoConfiguracion}
              </span>
            )}
          </p>
          <Link
            href={`/admin/clientes/${unidad.cliente.id}`}
            className="text-sm text-sage-600 hover:text-sage-700 font-medium"
          >
            {unidad.cliente.nombre}
          </Link>
        </div>
        {session && isAdmin(session.rol) && (
          <EliminarUnidadButton
            id={id}
            cantidadPagos={acuerdos.length}
            cantidadDocumentos={unidad.documentos.length}
          />
        )}
      </div>

      <UnidadTimeline pasos={pasosTimeline} actual={accionActual} envioId={unidad.envioId} />

      <FichaCasaForm
        endpoint={`/api/admin/unidades/${id}/ficha`}
        modo="unidad"
        esAdmin={!!session && isAdmin(session.rol)}
        initial={{
          ficha: leerFicha(unidad.ficha),
          materiales: leerMateriales(unidad.materiales),
          upgrades: unidad.upgrades ?? [],
          estadoComercial: unidad.estadoComercial,
        }}
      />

      <section className="bg-white rounded-2xl border border-[#E5E5E5] p-5 space-y-2" aria-label="Precio de la casa">
        <h2 className="text-sm font-bold uppercase tracking-widest text-sage-600">Precio</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          <div className="rounded-xl bg-[#F4F4F4] p-3">
            <p className="text-xs text-stone-500">Precio de lista (con IVA)</p>
            <p className="text-lg font-bold text-[#2F2F2F]" data-testid="precio-lista">{precioLista.total != null ? formatearUsd(precioLista.total) : "—"}</p>
            {precioLista.extras.length > 0 && (
              <p className="text-xs text-stone-500">
                Base {precioLista.base != null ? formatearUsd(precioLista.base) : "—"} + {precioLista.extras.map((e) => `${e.nombre} ${formatearUsd(e.precio)}`).join(" + ")}
              </p>
            )}
          </div>
          <div className="rounded-xl bg-[#F4F4F4] p-3">
            <p className="text-xs text-stone-500">Precio pactado con el cliente</p>
            <p className="text-lg font-bold text-[#2F2F2F]">{unidad.precioCliente != null ? formatearUsd(unidad.precioCliente) : "—"}</p>
          </div>
        </div>
      </section>

      {esAdminUnidad && filaCosto && <CostoPrecioTabla titulo="Costo y precio de esta casa" filas={[filaCosto]} tipoCambio={textoTipoCambio(costosEnvio!.parametros)} />}
      {esAdminUnidad && !unidad.envioId && (
        <p className="text-sm text-stone-500">El costo de la casa se calcula con los costos de su envío: asignala a un envío para verlo.</p>
      )}

      <UsarConfiguracionPedido unidadId={id} clientes={clientes} />

      <UnidadDetailForm
        mostrarCostos={esAdminUnidad}
        id={id}
        clientes={clientes}
        envios={envios.map((e) => ({
          id: e.id,
          codigo: e.codigo,
          costoLogisticoPorUnidad: esAdminUnidad ? costoLogisticoPorUnidad(e, e._count.unidades) : null,
          numeroPI: e.numeroPI,
          numeroContenedor: e.numeroContenedor,
          fechaArriboEstimado: e.fechaArriboEstimado?.toISOString() ?? null,
        }))}
        initial={{
          clienteId: unidad.clienteId,
          envioId: unidad.envioId,
          numeroFabrica: unidad.numeroFabrica,
          color: unidad.color,
          modelo: unidad.modelo,
          configuracion: unidad.configuracion as Record<string, unknown> | null,
          precioCliente: unidad.precioCliente,
          estadoFabricacion: unidad.estadoFabricacion,
          provinciaDestino: unidad.provinciaDestino,
          localidadDestino: unidad.localidadDestino,
          direccionEntrega: unidad.direccionEntrega,
          costoTransporteNacional: esAdminUnidad ? unidad.costoTransporteNacional : null,
          costoGrua: esAdminUnidad ? unidad.costoGrua : null,
          fechaEntregaEstimada: unidad.fechaEntregaEstimada?.toISOString() ?? null,
          fechaEntrega: unidad.fechaEntrega?.toISOString() ?? null,
          garantiaActivada: unidad.garantiaActivada,
          garantiaInicio: unidad.garantiaInicio?.toISOString() ?? null,
          garantiaFin: unidad.garantiaFin?.toISOString() ?? null,
          notas: unidad.notas,
        }}
        garantiaPorRecibo={reciboVigente?.estado === "confirmado" ? reciboVigente.numeroRecibo : null}
      />

      <ReciboUnidadSection unidadId={id} recibo={reciboVigente} />

      <div>
        <h2 className="text-sm font-bold uppercase tracking-widest text-sage-600 mb-4">
          Documentos de la unidad
        </h2>
        <DocumentosPorSeccion
          uploadUrl={`/api/admin/unidades/${id}/documentos`}
          subida={{ destino: "unidades", entidadId: id }}
          secciones={esAdminUnidad ? SECCIONES_UNIDAD : SECCIONES_UNIDAD.filter((s) => puedeVerDocumento(false, "unidad", { tipoDocumento: null, seccion: s.key }))}
          documentos={documentosUnidadConUrl}
          puedeEliminar={esAdminUnidad}
          tiposDocumento={tiposDocumentoPermitidos(esAdminUnidad, "unidad")}
        />
      </div>

      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-bold uppercase tracking-widest text-sage-600">
            Documentos del envío (04, 05, 06)
          </h2>
          {unidad.envio && (
            <Link
              href={`/admin/envios/${unidad.envio.id}`}
              className="text-xs text-sage-600 hover:text-sage-700 font-medium"
            >
              Ir al envío {nombreEnvio(unidad.envio)} →
            </Link>
          )}
        </div>
        {!unidad.envio ? (
          <div className="bg-white rounded-2xl border border-[#E5E5E5] p-5 text-sm text-stone-400">
            Esta unidad todavía no está asignada a ningún envío — esos documentos se cargan desde el
            detalle del envío una vez asignada.
          </div>
        ) : documentosEnvioConUrl.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#E5E5E5] p-5 text-sm text-stone-400">
            El envío todavía no tiene documentos en estas secciones. Se suben desde el detalle del envío.
          </div>
        ) : (
          <div className="space-y-3">
            {SECCIONES_ENVIO.map((s) => {
              const docs = documentosEnvioConUrl.filter((d) => d.seccion === s.key);
              if (docs.length === 0) return null;
              return (
                <div key={s.key} className="bg-white rounded-2xl border border-[#E5E5E5] p-5">
                  <h3 className="text-sm font-bold text-[#2F2F2F] mb-2">{s.titulo}</h3>
                  <div className="space-y-1.5">
                    {docs.map((d) => (
                      <div key={d.id} className="flex items-center justify-between text-sm">
                        <span className="text-[#2F2F2F]">{d.nombre}</span>
                        {d.signedUrl ? (
                          <a
                            href={d.signedUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sage-600 font-medium text-xs hover:underline"
                          >
                            Ver
                          </a>
                        ) : (
                          <span className="text-stone-300 text-xs">No disponible</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {esAdminUnidad && (["cobro", "pago"] as const).map((tipo) => (
        <PlanesUnidadSection
          key={tipo}
          tipo={tipo}
          unidad={{
            id,
            numeroUnidad: unidad.numeroUnidad,
            clienteNombre: unidad.cliente.nombre,
            modelo: unidad.modelo,
            precioCliente: unidad.precioCliente,
          }}
          planes={acuerdos.filter((a) => a.tipo === tipo)}
          rol={session?.rol ?? "vendedor"}
          ahora={new Date().toISOString()}
        >
          {tipo === "pago" && (
            <LogisticaUnidadReferencia
              unidadId={id}
              envio={unidad.envio ? { id: unidad.envio.id, numeroPI: unidad.envio.numeroPI } : null}
              costos={(unidad.envio?.costosLogistica ?? []).map((c) =>
                serializeCosto({
                  ...c,
                  envio: { numeroPI: unidad.envio!.numeroPI, numeroContenedor: unidad.envio!.numeroContenedor },
                })
              )}
            />
          )}
        </PlanesUnidadSection>
      ))}
    </div>
  );
}
