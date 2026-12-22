"use client";

import {
  CONCEPTO_LABELS,
  MODALIDAD_LABELS,
  ESTADO_CUOTA_LABELS,
  ESTADO_CUOTA_COLORS,
  type TipoAcuerdo,
} from "@/lib/cobranza/constantes";
import { sumaImportes } from "@/lib/cobranza/calc";
import { imputarCuotas, type CuotaImputada } from "@/lib/cobranza/imputacion";
import type { FilaPlanUnidad } from "@/lib/cobranza/planes-unidad";
import EliminarButton from "@/components/admin/EliminarButton";
import { isAdmin } from "@/lib/admin/roles";
import type { AcuerdoConDetalle } from "@/lib/cobranza/types";
import type { AccionesPlanes } from "@/components/admin/planes/useAccionesPlanes";
import { formatearSoloFecha } from "@/lib/fecha-ar";

// Tolerancia para comparar importes — misma que calc.ts.
const EPSILON = 0.01;

function formatMoneda(value: number, moneda: string): string {
  return `${moneda} ${value.toLocaleString("es-AR", { maximumFractionDigits: 2 })}`;
}

function formatFecha(value: string | null): string {
  return value ? formatearSoloFecha(value) : "—";
}

export const TEXTOS_TIPO: Record<
  TipoAcuerdo,
  { pagado: string; nuevoPlan: string; registrar: string; pagos: string; saldado: string; porcentaje: string }
> = {
  cobro: {
    pagado: "Total cobrado",
    nuevoPlan: "+ Nuevo plan de pago",
    registrar: "Registrar pago recibido",
    pagos: "Pagos recibidos",
    saldado: "✅ Unidad 100% saldada",
    porcentaje: "cobrado",
  },
  pago: {
    pagado: "Total pagado",
    nuevoPlan: "+ Nuevo pago a proveedor",
    registrar: "Registrar pago realizado",
    pagos: "Pagos realizados",
    saldado: "✅ Pagado completo",
    porcentaje: "pagado",
  },
};

/** Estado real de la cuota (imputacion.ts): "Parcial" si tiene pagos y le
 * queda saldo (aunque esté vencida, como antes). */
function estadoCuota(c: CuotaImputada): { label: string; color: string } {
  if (c.estado !== "pagado" && c.pagado > EPSILON) {
    return { label: "Parcial", color: "bg-blue-100 text-blue-700" };
  }
  return { label: ESTADO_CUOTA_LABELS[c.estado], color: ESTADO_CUOTA_COLORS[c.estado] };
}

/** Detalle de UNA unidad: cada plan como una sola sección (encabezado con
 * total y saldo, cuotas, y pagos del más reciente al más viejo). Cobranza:
 * el plan del cliente. Pagos: un plan por proveedor (fábrica, logística
 * nacional). */
export default function DetallePlanesUnidad({
  tipo,
  fila,
  rol,
  acciones,
  ahora = new Date(),
}: {
  tipo: TipoAcuerdo;
  fila: FilaPlanUnidad;
  rol: string;
  acciones: AccionesPlanes;
  ahora?: Date;
}) {
  void ahora;
  const esCobro = tipo === "cobro";

  if (fila.planes.length === 0) {
    return (
      <div className="bg-white rounded-xl p-4 space-y-3" data-testid={`detalle-${fila.key}`}>
        {esCobro && (
          <p className="text-sm text-stone-500">
            Valor total de la unidad:{" "}
            <strong className="text-[#2F2F2F]">
              {fila.unidad.precioCliente != null ? formatMoneda(fila.unidad.precioCliente, "USD") : "—"}
            </strong>
          </p>
        )}
        <p className="text-sm text-stone-500">
          {esCobro
            ? "Esta unidad todavía no tiene plan de pago."
            : "Todavía no hay pagos a proveedores (fábrica o logística nacional) cargados para esta unidad."}
        </p>
        <button
          type="button"
          onClick={() => acciones.abrirNuevoPlan(fila.unidad.id)}
          className="px-4 py-2 bg-[#D4B36A] hover:bg-[#c1a257] text-[#2F2F2F] font-bold text-sm rounded-lg transition-colors"
        >
          {TEXTOS_TIPO[tipo].nuevoPlan}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid={`detalle-${fila.key}`}>
      {!esCobro && (
        <button
          type="button"
          onClick={() => acciones.abrirNuevoPlan(fila.unidad.id)}
          className="px-4 py-2 bg-[#D4B36A] hover:bg-[#c1a257] text-[#2F2F2F] font-bold text-sm rounded-lg transition-colors"
        >
          {TEXTOS_TIPO.pago.nuevoPlan}
        </button>
      )}
      {fila.planes.map((plan) => (
        <PlanDePago key={plan.id} plan={plan} precioUnidad={fila.unidad.precioCliente} rol={rol} acciones={acciones} />
      ))}
    </div>
  );
}

/** Título del plan: en cobranza "Plan de pago"; en pagos, proveedor · concepto. */
function tituloPlan(plan: AcuerdoConDetalle): string {
  if (plan.tipo === "cobro") return "Plan de pago";
  const concepto = CONCEPTO_LABELS[plan.concepto as keyof typeof CONCEPTO_LABELS] ?? plan.concepto;
  return `${plan.contraparte} · ${concepto}`;
}

/** Un plan de pago como una sola sección: encabezado con total y saldo,
 * cuotas con estado y vencimiento, y pagos del más reciente al más viejo. */
export function PlanDePago({
  plan,
  precioUnidad,
  rol,
  acciones,
}: {
  plan: AcuerdoConDetalle;
  precioUnidad?: number | null;
  rol: string;
  acciones: AccionesPlanes;
}) {
  const esCobro = plan.tipo === "cobro";
  const t = TEXTOS_TIPO[esCobro ? "cobro" : "pago"];
  const cobrado = sumaImportes(plan.movimientos);
  const saldo = Math.max(0, plan.totalAcordado - cobrado);
  const porcentaje = plan.totalAcordado > 0 ? Math.min(100, (cobrado / plan.totalAcordado) * 100) : 0;
  const saldado = cobrado >= plan.totalAcordado - EPSILON;
  // Del más reciente al más viejo.
  const pagos = [...plan.movimientos].sort((a, b) => b.fecha.localeCompare(a.fecha));
  const n = plan.movimientos.length;
  const cuotasImputadas = imputarCuotas(plan.cuotas, plan.movimientos, new Date());

  return (
    <section className="bg-white rounded-xl p-4 space-y-4" aria-label={tituloPlan(plan)}>
      {/* Encabezado: total acordado y saldo pendiente */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-bold text-[#2F2F2F]">{tituloPlan(plan)}</h3>
          {plan.descripcion && <p className="text-sm text-stone-600">{plan.descripcion}</p>}
          {esCobro ? (
            <p className="text-xs text-stone-400 mt-0.5">
              Cliente: {plan.contraparte} · Valor de la unidad:{" "}
              {precioUnidad != null ? formatMoneda(precioUnidad, "USD") : "—"}
            </p>
          ) : (
            <p className="text-xs text-stone-400 mt-0.5">
              {plan.unidadId ? `Unidad ${plan.unidadNumero ?? "sin número"} · ${plan.clienteNombre}` : `Envío ${plan.envioCodigo ?? "sin código"} · cubre todas sus casas`}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => acciones.abrirRegistrarPago(plan)}
            className="px-3 py-2 bg-sage-500 hover:bg-sage-600 text-[#2F2F2F] font-bold text-xs rounded-lg transition-colors"
          >
            {t.registrar}
          </button>
          <button
            type="button"
            onClick={() => acciones.abrirEditarPlan(plan)}
            className="px-3 py-2 bg-white border border-[#E5E5E5] hover:border-stone-300 text-[#2F2F2F] font-bold text-xs rounded-lg transition-colors"
          >
            Editar plan
          </button>
          {isAdmin(rol) && (
            <EliminarButton
              label="Eliminar plan"
              confirmTitle="¿Eliminar el plan de pago completo?"
              confirmText={
                n > 0
                  ? `Se van a borrar el plan, sus ${plan.cuotas.length} cuota${plan.cuotas.length === 1 ? "" : "s"} y los ${n} pago${n === 1 ? "" : "s"} ${esCobro ? "recibido" : "realizado"}${n === 1 ? "" : "s"} registrado${n === 1 ? "" : "s"} (${formatMoneda(cobrado, plan.moneda)}). Esta acción no se puede deshacer.`
                  : `Se van a borrar el plan y sus ${plan.cuotas.length} cuota${plan.cuotas.length === 1 ? "" : "s"}. Esta acción no se puede deshacer.`
              }
              successMessage="Plan eliminado"
              onEliminar={() => acciones.eliminarPlan(plan)}
            />
          )}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3 text-sm">
        <Dato label="Total acordado" valor={formatMoneda(plan.totalAcordado, plan.moneda)} />
        <Dato label={t.pagado} valor={formatMoneda(cobrado, plan.moneda)} />
        <Dato
          label="Saldo pendiente"
          valor={formatMoneda(saldo, plan.moneda)}
          className={saldo > 0 ? "text-red-700" : "text-emerald-700"}
        />
      </div>
      <div>
        <div className="h-2 bg-stone-100 rounded-full overflow-hidden">
          <div className={`h-full ${saldado ? "bg-emerald-500" : "bg-[#D4B36A]"}`} style={{ width: `${porcentaje}%` }} />
        </div>
        <div className="flex items-center justify-between mt-1">
          <p className="text-xs text-stone-500">
            {Math.round(porcentaje)}% {t.porcentaje}
          </p>
          {saldado && (
            <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700">{t.saldado}</span>
          )}
        </div>
      </div>

      {/* Cuotas */}
      <div>
        <p className="text-xs font-bold uppercase tracking-wide text-stone-500 mb-1">Cuotas</p>
        {plan.cuotas.length === 0 ? (
          <p className="text-sm text-stone-400">Sin cuotas.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#F0F0F0] text-left text-stone-400 uppercase tracking-wide">
                  <th className="px-3 py-2 font-medium">Cuota</th>
                  <th className="px-3 py-2 font-medium">Importe</th>
                  <th className="px-3 py-2 font-medium">Vencimiento</th>
                  <th className="px-3 py-2 font-medium">Aplicado</th>
                  <th className="px-3 py-2 font-medium">Estado</th>
                </tr>
              </thead>
              <tbody>
                {plan.cuotas.map((c, i) => {
                  const aplicado = cuotasImputadas[i].pagado;
                  const estado = estadoCuota(cuotasImputadas[i]);
                  return (
                    <tr key={c.id} className="border-b border-[#F0F0F0] last:border-0">
                      <td className="px-3 py-2 text-[#2F2F2F] font-medium">{c.descripcion}</td>
                      <td className="px-3 py-2 text-stone-600 whitespace-nowrap">{formatMoneda(c.importe, plan.moneda)}</td>
                      <td className="px-3 py-2 text-stone-600 whitespace-nowrap">{formatFecha(c.vencimiento)}</td>
                      <td className="px-3 py-2 text-stone-600 whitespace-nowrap">{formatMoneda(aplicado, plan.moneda)}</td>
                      <td className="px-3 py-2">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-bold whitespace-nowrap ${estado.color}`}>
                          {estado.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pagos — del más reciente al más viejo */}
      <div data-pagos>
        <p className="text-xs font-bold uppercase tracking-wide text-stone-500 mb-1">{t.pagos}</p>
        {pagos.length === 0 ? (
          <p className="text-sm text-stone-400">Todavía no hay {t.pagos.toLowerCase()}.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#F0F0F0] text-left text-stone-400 uppercase tracking-wide">
                  <th className="px-3 py-2 font-medium">Fecha</th>
                  <th className="px-3 py-2 font-medium">Concepto</th>
                  <th className="px-3 py-2 font-medium">Importe</th>
                  <th className="px-3 py-2 font-medium">Modalidad</th>
                  <th className="px-3 py-2 font-medium">Comprobante</th>
                  <th className="px-3 py-2 font-medium">Notas</th>
                  <th className="px-3 py-2 font-medium">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {pagos.map((pago) => {
                  const cuota = plan.cuotas.find((c) => c.id === pago.cuotaId);
                  // Qué saldó este pago: la cuota si la tiene; si no, la
                  // descripción del plan.
                  const concepto = cuota?.descripcion ?? plan.descripcion ?? "Sin cuota específica";
                  return (
                    <tr key={pago.id} className="border-b border-[#F0F0F0] last:border-0">
                      <td className="px-3 py-2 text-[#2F2F2F] font-medium whitespace-nowrap">
                        {formatFecha(pago.fecha)}
                        {pago.fechaAConfirmar && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[11px] font-bold">a confirmar</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-stone-600">{concepto}</td>
                      <td className="px-3 py-2 text-stone-600 whitespace-nowrap">{formatMoneda(pago.importe, plan.moneda)}</td>
                      <td className="px-3 py-2 text-stone-600 whitespace-nowrap">
                        {MODALIDAD_LABELS[pago.modalidad as keyof typeof MODALIDAD_LABELS] ?? pago.modalidad}
                      </td>
                      <td className="px-3 py-2">
                        {pago.comprobanteSignedUrl ? (
                          <a
                            href={pago.comprobanteSignedUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sage-600 hover:text-sage-700 font-medium"
                          >
                            Ver
                          </a>
                        ) : (
                          <span className="text-stone-300">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-stone-500 max-w-[160px] truncate" title={pago.notas ?? ""}>
                        {pago.notas ?? "—"}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => acciones.abrirEditarPago(plan, pago)}
                          className="text-stone-500 hover:text-stone-700 font-medium mr-2"
                        >
                          Editar
                        </button>
                        {isAdmin(rol) && (
                          <EliminarButton
                            label="Eliminar"
                            confirmTitle="¿Eliminar este pago?"
                            successMessage="Pago eliminado"
                            onEliminar={() => acciones.eliminarPago(plan, pago)}
                            className="text-red-500 hover:text-red-700 font-medium"
                          />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

function Dato({ label, valor, className }: { label: string; valor: string; className?: string }) {
  return (
    <div>
      <p className="text-xs text-stone-400 uppercase tracking-wide">{label}</p>
      <p className={`font-bold ${className ?? "text-[#2F2F2F]"}`}>{valor}</p>
    </div>
  );
}
