"use client";

import { PlanDePago } from "@/components/admin/planes/DetallePlanesUnidad";
import { useAccionesPlanes } from "@/components/admin/planes/useAccionesPlanes";
import type { AcuerdoConDetalle } from "@/lib/cobranza/types";

const fmt = (n: number, moneda: string) => `${moneda} ${n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Pagos del envío a proveedores (planes que cubren todas sus casas, ej. la
 * PI de fábrica 30/70): total, pagado y pendiente, y cada plan con sus cuotas
 * y pagos. Solo administrador: la página no lo muestra a vendedores y la API
 * de cobranza es solo para administradores. */
export default function PagosEnvioSection({
  envio,
  planes,
  rol,
}: {
  envio: { id: string; nombre: string };
  planes: AcuerdoConDetalle[];
  rol: string;
}) {
  const { acciones, modales } = useAccionesPlanes({ tipo: "pago", unidades: [], envio });
  const porMoneda = new Map<string, { total: number; pagado: number }>();
  for (const p of planes) {
    const t = porMoneda.get(p.moneda) ?? { total: 0, pagado: 0 };
    t.total += p.totalAcordado;
    t.pagado += p.movimientos.reduce((a, m) => a + m.importe, 0);
    porMoneda.set(p.moneda, t);
  }

  return (
    <section className="bg-white rounded-2xl border border-[#E5E5E5] p-5 space-y-4" aria-label="Pagos del envío">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-bold uppercase tracking-widest text-sage-600">Pagos del envío a proveedores</h2>
        <button
          type="button"
          onClick={() => acciones.abrirNuevoPlan()}
          className="px-4 py-2 bg-[#D4B36A] hover:bg-[#c1a257] text-[#2F2F2F] font-bold text-sm rounded-lg transition-colors"
        >
          Nuevo pago del envío
        </button>
      </div>
      {planes.length === 0 ? (
        <p className="text-sm text-stone-500">Todavía no hay pagos del envío cargados (por ejemplo, la PI de fábrica).</p>
      ) : (
        <>
          {[...porMoneda.entries()].map(([moneda, t]) => (
            <dl key={moneda} className="grid grid-cols-3 gap-3" aria-label={`Totales en ${moneda}`}>
              <Dato titulo="Total" valor={fmt(t.total, moneda)} />
              <Dato titulo="Pagado" valor={fmt(t.pagado, moneda)} />
              <Dato titulo="Pendiente" valor={fmt(Math.max(0, t.total - t.pagado), moneda)} />
            </dl>
          ))}
          {planes.map((plan) => (
            <PlanDePago key={plan.id} plan={plan} rol={rol} acciones={acciones} />
          ))}
        </>
      )}
      {modales}
    </section>
  );
}

function Dato({ titulo, valor }: { titulo: string; valor: string }) {
  return (
    <div className="rounded-xl bg-[#F4F4F4] p-3">
      <dt className="text-xs text-stone-500">{titulo}</dt>
      <dd className="text-lg font-bold text-[#2F2F2F]">{valor}</dd>
    </div>
  );
}
