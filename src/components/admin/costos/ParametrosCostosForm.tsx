"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/admin/Toast";
import { ETIQUETA_PARAMETRO, type Parametros } from "@/lib/costos/parametros";

const inputClass =
  "w-full rounded-lg border border-[#E5E5E5] px-3 py-2 text-sm text-[#2F2F2F] bg-white focus:outline-none focus:ring-2 focus:ring-sage-500";
const labelClass = "text-sm font-medium text-[#2F2F2F]";

const TASAS = ["ivaVenta", "iibbVenta", "margenObjetivo", "derechoImportacion", "tasaEstadistica", "ivaImportacion", "ivaAdicional", "percepcionGanancias", "percepcionIibb"] as const;
type Tasa = (typeof TASAS)[number];

const ESTIMADOS_ENVIO: [keyof Parametros["estimadosEnvio"], string][] = [
  ["flete_maritimo", "Flete marítimo"],
  ["seguro", "Seguro"],
  ["despacho_honorarios", "Despacho + agencia + terminal + servicios"],
  ["deposito_fiscal", "Depósito fiscal"],
  ["flete_interno", "Flete interno"],
];
const ESTIMADOS_UNIDAD: [keyof Parametros["estimadosUnidad"], string][] = [
  ["otros", "Otros (SIM, por casa)"],
  ["instalacion", "Instalación (por casa)"],
];

const aPct = (x: number) => String(Math.round(x * 100000) / 1000);
const deTexto = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));

/** Edición de los parámetros de costos (solo administrador). Las tasas se
 * escriben en porcentaje (10,5) y se guardan como fracción (0,105). */
export default function ParametrosCostosForm({ initial }: { initial: Parametros }) {
  const router = useRouter();
  const { showSuccess, showError } = useToast();
  const [tasas, setTasas] = useState<Record<Tasa, string>>(Object.fromEntries(TASAS.map((t) => [t, aPct(initial[t])])) as Record<Tasa, string>);
  const [tc, setTc] = useState(String(initial.tipoCambioReferencia));
  const [tcFecha, setTcFecha] = useState(initial.tipoCambioFecha ?? "");
  const [tcFuente, setTcFuente] = useState(initial.tipoCambioFuente ?? "");
  const [envio, setEnvio] = useState(Object.fromEntries(ESTIMADOS_ENVIO.map(([k]) => [k, initial.estimadosEnvio[k]?.toString() ?? ""])) as Record<string, string>);
  const [unidad, setUnidad] = useState(Object.fromEntries(ESTIMADOS_UNIDAD.map(([k]) => [k, initial.estimadosUnidad[k]?.toString() ?? ""])) as Record<string, string>);
  const [precios, setPrecios] = useState(
    Object.fromEntries(["Flex 18", "Flex 38", "Flex 77"].map((m) => [m, initial.precioBaseModelos[m]?.toString() ?? ""])) as Record<string, string>,
  );
  const [aConfirmar, setAConfirmar] = useState(new Set(initial.aConfirmar));
  const [guardando, setGuardando] = useState(false);

  async function guardar() {
    setGuardando(true);
    const soloNumeros = (o: Record<string, string>) =>
      Object.fromEntries(Object.entries(o).flatMap(([k, v]) => (deTexto(v) === null ? [] : [[k, deTexto(v)]])));
    const body = {
      ...Object.fromEntries(TASAS.map((t) => [t, (deTexto(tasas[t]) ?? 0) / 100])),
      tipoCambioReferencia: deTexto(tc),
      tipoCambioFecha: tcFecha || null,
      tipoCambioFuente: tcFuente.trim() || null,
      estimadosEnvio: soloNumeros(envio),
      estimadosUnidad: soloNumeros(unidad),
      precioBaseModelos: soloNumeros(precios),
      aConfirmar: [...aConfirmar],
    };
    try {
      const res = await fetch("/api/admin/costos/parametros", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        showError(json?.details?.[0] ? `${json.error}: ${json.details[0].path?.join(".")}` : (json?.error ?? "No pudimos guardar."));
        return;
      }
      showSuccess();
      router.refresh();
    } catch {
      showError("No pudimos guardar. Probá de nuevo.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-[#E5E5E5] p-5 space-y-6">
      <div className="space-y-3">
        <h2 className="text-sm font-bold uppercase tracking-widest text-sage-600">Tasas (%)</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {TASAS.map((t) => (
            <div key={t} className="space-y-1.5">
              <label className="block space-y-1.5">
                <span className={labelClass}>{ETIQUETA_PARAMETRO[t]}</span>
                <input inputMode="decimal" className={inputClass} value={tasas[t]} onChange={(e) => setTasas((x) => ({ ...x, [t]: e.target.value }))} />
              </label>
              <label className="flex items-center gap-1.5 text-xs text-stone-500">
                <input
                  type="checkbox"
                  aria-label={`${ETIQUETA_PARAMETRO[t]} — a confirmar`}
                  checked={aConfirmar.has(t)}
                  onChange={(e) =>
                    setAConfirmar((s) => {
                      const n = new Set(s);
                      if (e.target.checked) n.add(t);
                      else n.delete(t);
                      return n;
                    })
                  }
                />
                A confirmar
              </label>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className="block space-y-1.5">
            <span className={labelClass}>{ETIQUETA_PARAMETRO.tipoCambioReferencia}</span>
            <input inputMode="decimal" className={inputClass} value={tc} onChange={(e) => setTc(e.target.value)} />
          </label>
          <label className="block space-y-1.5">
            <span className={labelClass}>Fecha del tipo de cambio</span>
            <input type="date" className={inputClass} value={tcFecha} onChange={(e) => setTcFecha(e.target.value)} />
          </label>
          <label className="block space-y-1.5">
            <span className={labelClass}>Fuente del tipo de cambio</span>
            <input className={inputClass} value={tcFuente} placeholder="BNA venta oficial (cierre)" onChange={(e) => setTcFuente(e.target.value)} />
          </label>
        </div>
        <p className="text-xs text-stone-500">Se usa en los costos en pesos que no traen su propio tipo de cambio.</p>
      </div>

      <Grupo titulo="Estimados por envío (USD, 40HQ con 2 casas)" campos={ESTIMADOS_ENVIO} valores={envio} onChange={setEnvio} />
      <Grupo titulo="Estimados por casa (USD)" campos={ESTIMADOS_UNIDAD} valores={unidad} onChange={setUnidad} />
      <Grupo
        titulo="Precio de lista base por modelo (USD con IVA; vacío = el del configurador)"
        campos={["Flex 18", "Flex 38", "Flex 77"].map((m) => [m, m])}
        valores={precios}
        onChange={setPrecios}
      />

      <button
        type="button"
        disabled={guardando}
        onClick={guardar}
        className="w-full py-3 bg-sage-500 hover:bg-sage-600 disabled:opacity-60 text-[#2F2F2F] font-bold text-sm rounded-xl transition-colors"
      >
        {guardando ? "Guardando..." : "Guardar parámetros"}
      </button>
    </div>
  );
}

function Grupo({
  titulo,
  campos,
  valores,
  onChange,
}: {
  titulo: string;
  campos: [string, string][];
  valores: Record<string, string>;
  onChange: (f: (v: Record<string, string>) => Record<string, string>) => void;
}) {
  return (
    <div className="space-y-3">
      <h2 className="text-sm font-bold uppercase tracking-widest text-sage-600">{titulo}</h2>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {campos.map(([k, etiqueta]) => (
          <label key={k} className="block space-y-1.5">
            <span className={labelClass}>{etiqueta}</span>
            <input inputMode="decimal" className={inputClass} value={valores[k] ?? ""} onChange={(e) => onChange((v) => ({ ...v, [k]: e.target.value }))} />
          </label>
        ))}
      </div>
    </div>
  );
}
