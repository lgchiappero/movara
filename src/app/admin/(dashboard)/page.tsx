import Link from "next/link";
import { db } from "@/lib/db";
import { estadoPedidoOptions, estadoPedidoLabels } from "@/lib/pedido/estado-pedido";
import { getAdminUser } from "@/lib/admin/current-user";
import { isAdmin, isAllowedForRole } from "@/lib/admin/roles";
import { ADMIN_NAV_ITEMS } from "@/lib/admin/nav-items";
import {
  estadoFabricacionOptions,
  estadoFabricacionLabels,
  estadoFabricacionColors,
  SECCIONES_UNIDAD,
  SECCIONES_CRITICAS_UNIDAD,
  type EstadoFabricacion,
} from "@/lib/envios/constantes";
import { ETAPA_LABELS, ETAPA_COLORS, type Etapa } from "@/lib/leads/constantes";
import { estadoGeneralEnvio } from "@/lib/envios/estado-general";
import { seccionesFaltantes } from "@/lib/dashboard/calc";
import UnidadesEnMovimientoGrid, {
  type UnidadMovimiento,
} from "@/components/admin/UnidadesEnMovimientoGrid";
import { calcularRangoPeriodo } from "@/lib/cobranza/periodo";
import { filasPorUnidad, metricasPlanes } from "@/lib/cobranza/planes-unidad";
import { esDeUnidad, serializeAcuerdo } from "@/lib/cobranza/serialize";
import { COSTO_INCLUDE, serializeCosto } from "@/lib/cobranza/logistica";
import {
  diasHastaSoloFecha,
  formatearFechaAR,
  formatearSoloFecha,
  inicioMesAR,
  inicioMesSoloFechaAR,
  mesAnioAR,
} from "@/lib/fecha-ar";
import { hrefIndicadorLead, whereIndicadorLead } from "@/lib/indicadores/leads";
import { hrefIndicadorUnidad, whereIndicadorUnidad } from "@/lib/indicadores/unidades";
import { hrefIndicadorPedido, hrefPedidosPorEstado, whereIndicadorPedido } from "@/lib/indicadores/pedidos";
import { whereCitasDelDia } from "@/lib/indicadores/citas";
import { cobradoEnRango, cobrosQueVencenEnLaSemana, cobrosVencidos } from "@/lib/indicadores/cobros";
import { metricasPagos, pagosVencidos, totalPorMoneda } from "@/lib/indicadores/pagos";
import { formatMontos } from "@/lib/indicadores/montos";
import { proximoPasoCorto } from "@/lib/envios/timeline";
import { resumenCobranzaPorUnidad, RESUMEN_COBRANZA_VACIO, type ResumenCobranzaUnidad } from "@/lib/cobranza/resumen-unidad";

const MESES_LABEL = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

export const dynamic = "force-dynamic";

const SECCION_TITULOS: Record<string, string> = Object.fromEntries(
  SECCIONES_UNIDAD.map((s) => [s.key, s.titulo])
);

const CITA_ESTADO_LABELS: Record<string, string> = {
  confirmada: "Confirmada",
  cancelada: "Cancelada",
  completada: "Completada",
};

const CITA_ESTADO_COLORS: Record<string, string> = {
  confirmada: "bg-[#D4B36A]/20 text-[#8a6d2e]",
  cancelada: "bg-stone-200 text-stone-500",
  completada: "bg-emerald-100 text-emerald-700",
};

const BOTON_VER_ALERTA =
  "flex-shrink-0 px-3 py-1.5 bg-white border border-red-200 hover:bg-red-50 text-red-700 font-bold text-xs rounded-lg transition-colors whitespace-nowrap";

function diasRestantesLabel(dias: number | null): string {
  if (dias === null) return "—";
  if (dias < 0) return "Vencido";
  if (dias === 0) return "Hoy";
  return `${dias} día${dias === 1 ? "" : "s"}`;
}

type UnidadParaGrilla = {
  id: string;
  clienteId: string;
  numeroUnidad: string | null;
  modelo: string | null;
  precioCliente: number | null;
  provinciaDestino: string | null;
  estadoFabricacion: string;
  createdAt: Date;
  fechaEntrega: Date | null;
  cliente: { nombre: string };
  envio: { numeroPI: string | null; fechaEmbarque: Date | null; fechaArriboEstimado: Date | null } | null;
};

function toUnidadMovimiento(u: UnidadParaGrilla, resumenMap: Map<string, ResumenCobranzaUnidad>): UnidadMovimiento {
  const resumen = resumenMap.get(u.id) ?? RESUMEN_COBRANZA_VACIO;
  return {
    id: u.id,
    numeroUnidad: u.numeroUnidad,
    clienteNombre: u.cliente.nombre,
    modelo: u.modelo,
    envioNumeroPI: u.envio?.numeroPI ?? null,
    estadoFabricacion: u.estadoFabricacion,
    tienePrecio: u.precioCliente != null,
    fechaEmbarque: u.envio?.fechaEmbarque?.toISOString() ?? null,
    fechaArriboEstimado: u.envio?.fechaArriboEstimado?.toISOString() ?? null,
    fechaEntrega: u.fechaEntrega?.toISOString() ?? null,
    provinciaDestino: u.provinciaDestino,
    cobradoUSD: resumen.cobradoUSD,
    ultimoCobroFecha: resumen.ultimoCobroFecha?.toISOString() ?? null,
    proximoPaso: proximoPasoCorto({
      clienteId: u.clienteId,
      modelo: u.modelo,
      precioCliente: u.precioCliente,
      estadoFabricacion: u.estadoFabricacion,
      createdAt: u.createdAt,
      fechaEntrega: u.fechaEntrega,
      fechaEmbarque: u.envio?.fechaEmbarque ?? null,
      primerCobroFecha: resumen.primerCobroFecha,
      primerPagoFabricaFecha: resumen.primerPagoFabricaFecha,
    }),
  };
}

export default async function AdminDashboardPage() {
  const now = new Date();
  const hace24hs = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  // Mes anterior al actual, en el calendario argentino (cierre de período).
  const { mes: mesAnteriorNum, anio: anioAnterior } = mesAnioAR(inicioMesAR(now, -1));

  const include = {
    unidad: {
      select: { numeroUnidad: true, modelo: true, estadoFabricacion: true, cliente: { select: { id: true, nombre: true } } },
    },
    cuotas: { orderBy: { vencimiento: "asc" as const } },
    movimientos: { orderBy: { fecha: "desc" as const } },
  };

  // La sesión primero: al vendedor no se le consultan cobros, pagos ni costos.
  const sesionDash = await getAdminUser();
  const consultarFinanzas = !!sesionDash && isAdmin(sesionDash.rol);
  const [
    leadsHoy,
    leadsEnNegociacion,
    leadsGanadosMes,
    estadoCounts,
    session,
    unidadesActivas,
    unidadesActualizadas24h,
    unidadesEntregadas,
    unidadesPorEstadoRaw,
    envios,
    citasHoy,
    leadsSinRespuesta,
    unidadesEntregadasMes,
    acuerdosCobroRaw,
    acuerdosPagoRaw,
    costosRaw,
    unidadesEnAduanaLargas,
    pedidosSinAnticipo,
    leadsPipelineResumen,
    mesAnteriorCierre,
    mesAnteriorTuvoMovimientos,
  ] = await Promise.all([
    // Cada contador usa el mismo `where` que la lista a la que linkea
    // (src/lib/indicadores): no pueden diferir.
    db.lead.count({ where: whereIndicadorLead("nuevos_hoy", now) }),
    db.lead.count({ where: whereIndicadorLead("en_negociacion", now) }),
    db.lead.count({ where: whereIndicadorLead("ganados_mes", now) }),
    db.configuracionPedido.groupBy({ by: ["estadoPedido"], _count: { _all: true } }),
    Promise.resolve(sesionDash),
    db.unidad.findMany({
      where: whereIndicadorUnidad("activas", now),
      include: {
        documentos: { select: { seccion: true } },
        cliente: { select: { nombre: true } },
        envio: { select: { numeroPI: true, fechaEmbarque: true, fechaArriboEstimado: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    db.unidad.findMany({
      where: { updatedAt: { gte: hace24hs } },
      select: { id: true, numeroUnidad: true, estadoFabricacion: true, cliente: { select: { nombre: true } } },
      orderBy: { updatedAt: "desc" },
      take: 10,
    }),
    db.unidad.findMany({
      where: { estadoFabricacion: "entregado" },
      select: {
        id: true,
        clienteId: true,
        numeroUnidad: true,
        modelo: true,
        precioCliente: true,
        provinciaDestino: true,
        estadoFabricacion: true,
        createdAt: true,
        fechaEntrega: true,
        cliente: { select: { nombre: true } },
        envio: { select: { numeroPI: true, fechaEmbarque: true, fechaArriboEstimado: true } },
      },
      orderBy: { fechaEntrega: "desc" },
    }),
    db.unidad.groupBy({ by: ["estadoFabricacion"], _count: { _all: true } }),
    db.envio.findMany({
      select: {
        id: true,
        numeroPI: true,
        numeroContenedor: true,
        fechaArriboEstimado: true,
        unidades: { select: { estadoFabricacion: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    db.cita.findMany({ where: whereCitasDelDia(now), orderBy: { horario: "asc" } }),
    db.lead.count({ where: whereIndicadorLead("sin_atender", now) }),
    db.unidad.count({ where: whereIndicadorUnidad("entregadas_mes", now) }),
    // Bloque Financiero y alertas de cobros/pagos: los planes completos, para
    // calcular con las mismas funciones que /admin/cobranza y /admin/pagos.
    consultarFinanzas ? db.acuerdoPago.findMany({ where: { tipo: "cobro" }, include }) : Promise.resolve([]),
    consultarFinanzas ? db.acuerdoPago.findMany({ where: { tipo: "pago" }, include }) : Promise.resolve([]),
    consultarFinanzas ? db.costoLogistica.findMany({ include: COSTO_INCLUDE }) : Promise.resolve([]),
    db.unidad.count({ where: whereIndicadorUnidad("aduana_demorada", now) }),
    db.configuracionPedido.count({ where: whereIndicadorPedido("sin_anticipo", now) }),
    db.lead.findMany({
      where: whereIndicadorLead("activos", now),
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { id: true, nombre: true, apellido: true, etapa: true, createdAt: true },
    }),
    db.cierrePeriodo.findUnique({ where: { mes_anio: { mes: mesAnteriorNum, anio: anioAnterior } } }),
    // Solo tiene sentido avisar "sin cerrar" si el mes anterior tuvo algo
    // de actividad — un negocio recién arrancado no debería ver esta
    // alerta desde el primer día. Movimiento.fecha es solo fecha.
    db.movimiento.count({ where: { fecha: { gte: inicioMesSoloFechaAR(now, -1), lt: inicioMesSoloFechaAR(now) } } }),
  ]);

  const rol = session?.rol ?? "vendedor";
  // Cobros, pagos y montos: solo administrador (el vendedor no los ve).
  const esAdminDash = isAdmin(rol);

  // Cobros: las mismas filas por unidad que /admin/cobranza.
  const acuerdosCobro = acuerdosCobroRaw.map(serializeAcuerdo).filter(esDeUnidad);
  const unidadesConCobro = new Map(
    acuerdosCobro.map((a) => [
      a.unidadId,
      { id: a.unidadId, numeroUnidad: a.unidadNumero, clienteNombre: a.clienteNombre, modelo: a.unidadModelo, precioCliente: null },
    ])
  );
  const filasCobro = filasPorUnidad([...unidadesConCobro.values()], acuerdosCobro, now);
  const cobranza = metricasPlanes(filasCobro, now);
  const cobradoEsteMes = cobradoEnRango(acuerdosCobro, calcularRangoPeriodo("mes_actual", now));
  const cobroVencido = cobrosVencidos(filasCobro, now);
  const cobroSemana = cobrosQueVencenEnLaSemana(filasCobro, now);
  const unidadesCobroVencido = cobroVencido.filas.length;
  const unidadesVencenSemanaCobro = cobroSemana.filas.length;

  // Pagos: las mismas funciones que las tarjetas de /admin/pagos.
  const acuerdosPago = acuerdosPagoRaw.map(serializeAcuerdo);
  const costos = costosRaw.map(serializeCosto);
  const pagos = metricasPagos(acuerdosPago, costos, now);
  const pagosVencidosFilas = pagosVencidos(acuerdosPago, costos, now);

  const countByEstado = Object.fromEntries(
    estadoCounts.map((e) => [e.estadoPedido, e._count._all])
  ) as Record<string, number>;
  const countByEstadoUnidad = Object.fromEntries(
    unidadesPorEstadoRaw.map((e) => [e.estadoFabricacion, e._count._all])
  ) as Record<string, number>;

  const unidadesConFaltantes = unidadesActivas
    .map((u) => ({
      id: u.id,
      numeroUnidad: u.numeroUnidad,
      clienteNombre: u.cliente.nombre,
      faltantes: seccionesFaltantes(
        u.documentos.map((d) => d.seccion),
        SECCIONES_CRITICAS_UNIDAD
      ),
    }))
    .filter((u) => u.faltantes.length > 0);

  const resumenCobranzaMap = await resumenCobranzaPorUnidad([
    ...unidadesActivas.map((u) => u.id),
    ...unidadesEntregadas.map((u) => u.id),
  ]);
  const unidadesEnMovimiento: UnidadMovimiento[] = unidadesActivas.map((u) =>
    toUnidadMovimiento(u, resumenCobranzaMap)
  );
  const unidadesEntregadasGrilla: UnidadMovimiento[] = unidadesEntregadas.map((u) =>
    toUnidadMovimiento(u, resumenCobranzaMap)
  );

  const enviosConDerivados = envios.map((e) => ({
    ...e,
    estado: estadoGeneralEnvio(e.unidades),
    dias: e.fechaArriboEstimado ? diasHastaSoloFecha(e.fechaArriboEstimado, now) : null,
    cantidadUnidades: e.unidades.length,
  }));
  const enviosActivos = enviosConDerivados.filter((e) => e.estado !== "entregado");

  // Alertas urgentes: exactamente las 4 condiciones pedidas (leads sin
  // contactar +48hs, documentación faltante, cobros vencidos, unidades en
  // aduana +15 días). Los avisos de "envíos con arribo próximo" y "citas
  // pendientes hoy" que antes vivían acá se sacaron de este bloque: el
  // segundo ya se cubre en detalle en "Agenda del día", y el primero no
  // forma parte de la lista pedida.
  const hayAlertas =
    leadsSinRespuesta > 0 ||
    unidadesConFaltantes.length > 0 ||
    pedidosSinAnticipo > 0 ||
    unidadesEnAduanaLargas > 0 ||
    (esAdminDash &&
      (unidadesCobroVencido > 0 ||
        pagosVencidosFilas.length > 0 ||
        unidadesVencenSemanaCobro > 0 ||
        (mesAnteriorCierre === null && mesAnteriorTuvoMovimientos > 0)));

  const accesosRapidos = ADMIN_NAV_ITEMS.filter(
    (item) => item.href !== "/admin" && isAllowedForRole(rol, item.href)
  );

  const MOSTRAR_MAX_FALTANTES = 15;

  return (
    <div className="space-y-8">
      <div>
        <p className="text-[#D4B36A] text-xs font-bold uppercase tracking-widest mb-1">Panel MOVARA</p>
        <h1 className="text-2xl font-bold text-[#1a1a1a]">Dashboard</h1>
      </div>

      {/* 1. Alertas urgentes */}
      {hayAlertas && (
        <div className="rounded-2xl border border-[#F3C6C6] p-5 space-y-3" style={{ backgroundColor: "#fff0f0" }}>
          <h2 className="text-sm font-bold uppercase tracking-widest text-red-700">
            ⚠️ Alertas y acciones urgentes
          </h2>
          <ul className="space-y-2 text-sm text-red-800">
            {leadsSinRespuesta > 0 && (
              <li className="flex items-center justify-between gap-3">
                <span>
                  <strong>{leadsSinRespuesta}</strong> lead{leadsSinRespuesta === 1 ? "" : "s"} sin respuesta hace
                  más de 48hs
                </span>
                <Link href={hrefIndicadorLead("sin_atender")} className={BOTON_VER_ALERTA}>
                  Ver →
                </Link>
              </li>
            )}
            {unidadesConFaltantes.length > 0 && (
              <li className="flex items-center justify-between gap-3">
                <span>
                  <strong>{unidadesConFaltantes.length}</strong> unidad
                  {unidadesConFaltantes.length === 1 ? "" : "es"} con documentación incompleta en secciones
                  críticas
                </span>
                <Link
                  href={
                    unidadesConFaltantes.length === 1
                      ? `/admin/unidades/${unidadesConFaltantes[0].id}`
                      : "#documentacion-faltante"
                  }
                  className={BOTON_VER_ALERTA}
                >
                  Ver →
                </Link>
              </li>
            )}
            {pedidosSinAnticipo > 0 && (
              <li className="flex items-center justify-between gap-3">
                <span>
                  <strong>{pedidosSinAnticipo}</strong> pedido{pedidosSinAnticipo === 1 ? "" : "s"} confirmado
                  {pedidosSinAnticipo === 1 ? "" : "s"} hace más de 7 días sin ningún cobro registrado
                </span>
                <Link href={hrefIndicadorPedido("sin_anticipo")} className={BOTON_VER_ALERTA}>
                  Ver →
                </Link>
              </li>
            )}
            {unidadesEnAduanaLargas > 0 && (
              <li className="flex items-center justify-between gap-3">
                <span>
                  <strong>{unidadesEnAduanaLargas}</strong> unidad{unidadesEnAduanaLargas === 1 ? "" : "es"} en
                  aduana hace más de 15 días
                </span>
                <Link href={hrefIndicadorUnidad("aduana_demorada")} className={BOTON_VER_ALERTA}>
                  Ver →
                </Link>
              </li>
            )}
            {esAdminDash && unidadesCobroVencido > 0 && (
              <li className="flex items-center justify-between gap-3">
                <span>
                  <strong>{unidadesCobroVencido}</strong> unidad{unidadesCobroVencido === 1 ? "" : "es"} con cuotas de
                  cobro vencidas — saldo vencido <strong>{formatMontos(cobroVencido.saldo)}</strong>
                </span>
                <Link href="/admin/cobranza?estado=vencidas" className={BOTON_VER_ALERTA}>
                  Ver →
                </Link>
              </li>
            )}
            {esAdminDash && pagosVencidosFilas.length > 0 && (
              <li className="flex items-center justify-between gap-3">
                <span>
                  <strong>{pagosVencidosFilas.length}</strong> pago{pagosVencidosFilas.length === 1 ? "" : "s"} a
                  proveedores vencido{pagosVencidosFilas.length === 1 ? "" : "s"} — saldo vencido{" "}
                  <strong>{formatMontos(totalPorMoneda(pagosVencidosFilas))}</strong>
                </span>
                <Link href="/admin/pagos?estado=vencido" className={BOTON_VER_ALERTA}>
                  Ver →
                </Link>
              </li>
            )}
            {esAdminDash && unidadesVencenSemanaCobro > 0 && (
              <li className="flex items-center justify-between gap-3">
                <span>
                  <strong>{unidadesVencenSemanaCobro}</strong> unidad{unidadesVencenSemanaCobro === 1 ? "" : "es"} con
                  cuotas de cobro que vencen en los próximos 7 días — saldo{" "}
                  <strong>{formatMontos(cobroSemana.saldo)}</strong>
                </span>
                <Link href="/admin/cobranza?vence=semana" className={BOTON_VER_ALERTA}>
                  Ver →
                </Link>
              </li>
            )}
            {esAdminDash && mesAnteriorCierre === null && mesAnteriorTuvoMovimientos > 0 && (
              <li className="flex items-center justify-between gap-3">
                <span>
                  Período {MESES_LABEL[mesAnteriorNum - 1]} {anioAnterior} sin cerrar
                </span>
                <Link href="/admin/cobranza?tab=cierres" className={BOTON_VER_ALERTA}>
                  Ver →
                </Link>
              </li>
            )}
          </ul>
        </div>
      )}

      {/* 2. Agenda del día */}
      <div className="bg-white rounded-2xl border border-[#E5E5E5] p-5">
        <h2 className="text-sm font-bold uppercase tracking-widest text-stone-500 mb-4">
          Agenda del día ({citasHoy.length})
        </h2>
        {citasHoy.length === 0 ? (
          <p className="text-sm text-stone-400">Sin citas agendadas hoy.</p>
        ) : (
          <ul className="divide-y divide-[#F0F0F0]">
            {citasHoy.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/admin/agenda?citaId=${c.id}`}
                  className="py-3 flex items-center justify-between gap-3 text-sm -mx-2 px-2 rounded-lg hover:bg-stone-50 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-stone-500 text-xs font-bold whitespace-nowrap">{c.horario}</span>
                    <span className="font-medium text-[#1a1a1a] truncate">{c.nombre}</span>
                  </div>
                  <span
                    className={`px-2 py-1 rounded-full text-xs font-bold whitespace-nowrap ${
                      CITA_ESTADO_COLORS[c.estado] ?? "bg-stone-100 text-stone-500"
                    }`}
                  >
                    {CITA_ESTADO_LABELS[c.estado] ?? c.estado}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* 3. KPIs unificados */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <KpiColumn
          title="💼 Ventas"
          items={[
            { label: "Leads nuevos hoy", value: leadsHoy, href: hrefIndicadorLead("nuevos_hoy") },
            { label: "En negociación", value: leadsEnNegociacion, href: hrefIndicadorLead("en_negociacion") },
            { label: "Ganados este mes", value: leadsGanadosMes, href: hrefIndicadorLead("ganados_mes") },
          ]}
        />
        <KpiColumn
          title="📦 Operaciones"
          items={[
            { label: "Unidades activas", value: unidadesActivas.length, href: hrefIndicadorUnidad("activas") },
            {
              label: "En aduana ahora",
              value: countByEstadoUnidad["en_aduana"] ?? 0,
              href: hrefIndicadorUnidad("en_aduana"),
            },
            {
              label: "Entregadas este mes",
              value: unidadesEntregadasMes,
              href: hrefIndicadorUnidad("entregadas_mes"),
            },
          ]}
        />
        {esAdminDash && (
        <KpiColumn
          title="💰 Financiero"
          items={[
            // Monedas por separado, con las mismas funciones que las
            // tarjetas de /admin/cobranza y /admin/pagos.
            {
              label: "Cobrado este mes",
              value: formatMontos(cobradoEsteMes, 0),
              href: "/admin/cobranza",
            },
            { label: "Por cobrar", value: formatMontos(cobranza.pendiente, 0), href: "/admin/cobranza?estado=con_saldo" },
            {
              label: "Vence esta semana",
              value: unidadesVencenSemanaCobro,
              href: "/admin/cobranza?vence=semana",
            },
            {
              label: "Pagado este mes",
              value: formatMontos(pagos.pagadoMes, 0),
              href: "/admin/pagos",
            },
            { label: "Por pagar", value: formatMontos(pagos.porPagar, 0), href: "/admin/pagos" },
          ]}
        />
        )}
      </div>

      {/* 4. Pipeline activo */}
      <div className="bg-white rounded-2xl border border-[#E5E5E5] p-5">
        <h2 className="text-sm font-bold uppercase tracking-widest text-stone-500 mb-4">Pipeline activo</h2>
        {leadsPipelineResumen.length === 0 ? (
          <p className="text-sm text-stone-400">No hay leads activos en el pipeline.</p>
        ) : (
          <ul className="divide-y divide-[#F0F0F0]">
            {leadsPipelineResumen.map((l) => (
              <li key={l.id}>
                <Link
                  href={`/admin/pipeline?leadId=${l.id}`}
                  className="py-3 flex items-center justify-between text-sm -mx-2 px-2 rounded-lg hover:bg-stone-50 transition-colors"
                >
                  <div>
                    <p className="font-medium text-[#1a1a1a]">
                      {l.nombre} {l.apellido ?? ""}
                    </p>
                    <p className="text-xs text-stone-400">{formatearFechaAR(l.createdAt)}</p>
                  </div>
                  <span className={`px-2 py-1 rounded-full text-xs font-bold ${ETAPA_COLORS[l.etapa as Etapa]}`}>
                    {ETAPA_LABELS[l.etapa as Etapa] ?? l.etapa}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Link href="/admin/pipeline" className="inline-block mt-4 text-sm text-[#D4B36A] font-bold hover:underline">
          Ver pipeline completo →
        </Link>
      </div>

      {/* 5. Grilla de unidades en movimiento (con tabs Activas/Entregadas + búsqueda) */}
      <div className="bg-white rounded-2xl border border-[#E5E5E5] p-5">
        <h2 className="text-sm font-bold uppercase tracking-widest text-stone-500 mb-4">
          Unidades en movimiento
        </h2>
        <UnidadesEnMovimientoGrid activas={unidadesEnMovimiento} entregadas={unidadesEntregadasGrilla} />
      </div>

      <div className="bg-white rounded-2xl border border-[#E5E5E5] p-5 space-y-4">
        <h2 className="text-sm font-bold uppercase tracking-widest text-stone-500">Resumen del día</h2>
        <div className="bg-[#f5f5f5] rounded-xl p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-stone-500 mb-2">
            Unidades actualizadas (24hs)
          </p>
          {unidadesActualizadas24h.length === 0 ? (
            <p className="text-sm text-stone-400">Sin cambios en las últimas 24hs.</p>
          ) : (
            <ul className="space-y-1">
              {unidadesActualizadas24h.map((u) => (
                <li key={u.id} className="text-sm flex items-center justify-between gap-2">
                  <span className="truncate">
                    {u.numeroUnidad ?? "Sin número"} · {u.cliente.nombre}
                  </span>
                  <span className="text-stone-500 text-xs whitespace-nowrap">
                    {estadoFabricacionLabels[u.estadoFabricacion as EstadoFabricacion] ?? u.estadoFabricacion}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#E5E5E5] p-5">
        <h2 className="text-sm font-bold uppercase tracking-widest text-stone-500 mb-4">Envíos activos</h2>
        {enviosActivos.length === 0 ? (
          <p className="text-sm text-stone-400">No hay envíos activos — todos entregados.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E5E5E5] text-left text-stone-500 text-xs uppercase tracking-wide">
                  <th className="px-4 py-3 font-medium">N° PI</th>
                  <th className="px-4 py-3 font-medium">N° Contenedor</th>
                  <th className="px-4 py-3 font-medium">Arribo estimado</th>
                  <th className="px-4 py-3 font-medium">Días restantes</th>
                  <th className="px-4 py-3 font-medium">Unidades</th>
                  <th className="px-4 py-3 font-medium">Estado general</th>
                  <th className="px-4 py-3 font-medium">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {enviosActivos.map((e) => (
                  <tr key={e.id} className="border-b border-[#F0F0F0] last:border-0">
                    <td className="px-4 py-3 font-medium text-[#2F2F2F]">{e.numeroPI || "—"}</td>
                    <td className="px-4 py-3 text-stone-600">{e.numeroContenedor || "—"}</td>
                    <td className="px-4 py-3 text-stone-600">
                      {e.fechaArriboEstimado
                        ? formatearSoloFecha(e.fechaArriboEstimado)
                        : "—"}
                    </td>
                    <td className="px-4 py-3 text-stone-600">{diasRestantesLabel(e.dias)}</td>
                    <td className="px-4 py-3 text-stone-600">{e.cantidadUnidades}</td>
                    <td className="px-4 py-3">
                      {e.estado ? (
                        <span className="px-2 py-1 rounded-full text-xs font-bold bg-stone-100 text-stone-600">
                          {estadoFabricacionLabels[e.estado]}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Link href={`/admin/envios/${e.id}`} className="text-sage-600 hover:text-sage-700 font-medium">
                        Ver detalle
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-[#E5E5E5] p-5">
        <h2 className="text-sm font-bold uppercase tracking-widest text-stone-500 mb-4">Unidades por estado</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {estadoFabricacionOptions.map((estado) => (
            <Link
              key={estado}
              href={`/admin/unidades?estado=${estado}`}
              className={`rounded-xl py-4 text-center transition-opacity hover:opacity-80 ${estadoFabricacionColors[estado]}`}
            >
              <p className="text-2xl font-bold">{countByEstadoUnidad[estado] ?? 0}</p>
              <p className="text-xs mt-1">{estadoFabricacionLabels[estado]}</p>
            </Link>
          ))}
        </div>
      </div>

      <div id="documentacion-faltante" className="bg-white rounded-2xl border border-[#E5E5E5] p-5">
        <h2 className="text-sm font-bold uppercase tracking-widest text-stone-500 mb-4">Documentación faltante</h2>
        {unidadesConFaltantes.length === 0 ? (
          <p className="text-sm text-stone-400">
            Todas las unidades activas tienen su documentación crítica completa.
          </p>
        ) : (
          <div className="space-y-1.5">
            {unidadesConFaltantes.slice(0, MOSTRAR_MAX_FALTANTES).map((u) => (
              <div
                key={u.id}
                className="flex items-center justify-between gap-3 text-sm py-2 px-3 rounded-lg border border-[#F0F0F0]"
              >
                <div className="min-w-0">
                  <p className="font-medium text-[#2F2F2F] truncate">
                    {u.numeroUnidad ?? "Sin número"} · {u.clienteNombre}
                  </p>
                  <p className="text-xs text-stone-400 truncate">
                    Faltan: {u.faltantes.map((k) => SECCION_TITULOS[k] ?? k).join(", ")}
                  </p>
                </div>
                <Link
                  href={`/admin/unidades/${u.id}`}
                  className="flex-shrink-0 px-3 py-1.5 bg-sage-500 hover:bg-sage-600 text-[#2F2F2F] font-bold text-xs rounded-lg transition-colors"
                >
                  Completar
                </Link>
              </div>
            ))}
            {unidadesConFaltantes.length > MOSTRAR_MAX_FALTANTES && (
              <Link href="/admin/unidades" className="block text-sm text-sage-600 hover:underline pt-1">
                Ver las {unidadesConFaltantes.length - MOSTRAR_MAX_FALTANTES} restantes en /admin/unidades →
              </Link>
            )}
          </div>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-[#E5E5E5] p-5">
        <h2 className="text-sm font-bold uppercase tracking-widest text-stone-500 mb-4">Pedidos por estado</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {estadoPedidoOptions.map((estado) => (
            <Link
              key={estado}
              href={hrefPedidosPorEstado(estado)}
              className="block text-center bg-[#f5f5f5] rounded-xl py-4 hover:bg-stone-200 transition-colors"
            >
              <p className="text-2xl font-bold text-[#1a1a1a]">{countByEstado[estado] ?? 0}</p>
              <p className="text-xs text-stone-500 mt-1">{estadoPedidoLabels[estado]}</p>
            </Link>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#E5E5E5] p-5">
        <h2 className="text-sm font-bold uppercase tracking-widest text-stone-500 mb-2">
          Google Analytics 4
        </h2>
        <div className="bg-[#f5f5f5] rounded-xl h-48 flex items-center justify-center text-stone-400 text-sm text-center px-6">
          GA4 aún no configurado. Cuando tengas el ID de propiedad, este espacio va a mostrar el
          reporte embebido.
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {accesosRapidos.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="bg-white rounded-2xl border border-[#E5E5E5] p-5 text-center hover:border-[#D4B36A] transition-colors"
          >
            <span className="text-2xl" aria-hidden>
              {item.icon}
            </span>
            <p className="text-sm font-bold text-[#1a1a1a] mt-2">{item.label}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}

function KpiColumn({
  title,
  items,
}: {
  title: string;
  items: { label: string; value: string | number; href?: string }[];
}) {
  return (
    <div className="bg-white rounded-2xl border border-[#E5E5E5] p-5 space-y-4">
      <h3 className="text-sm font-bold uppercase tracking-widest text-stone-500">{title}</h3>
      <div className="space-y-3">
        {items.map((item) =>
          item.href ? (
            <Link
              key={item.label}
              href={item.href}
              className="flex items-center justify-between gap-2 -mx-2 px-2 py-1 rounded-lg hover:bg-stone-50 transition-colors"
            >
              <span className="text-sm text-stone-500">{item.label}</span>
              <span className="text-xl font-bold text-[#2F2F2F] whitespace-nowrap">{item.value}</span>
            </Link>
          ) : (
            <div key={item.label} className="flex items-center justify-between gap-2 px-2 py-1">
              <span className="text-sm text-stone-500">{item.label}</span>
              <span className="text-xl font-bold text-[#2F2F2F] whitespace-nowrap">{item.value}</span>
            </div>
          )
        )}
      </div>
    </div>
  );
}
