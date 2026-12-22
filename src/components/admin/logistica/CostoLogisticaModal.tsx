"use client";

import { useState } from "react";
import { enviarFormularioConArchivos, mensajeDeError } from "@/lib/admin/subida-cliente";
import { TIPOS_MOVARA } from "@/lib/admin/tipos-archivo";
import FileUpload from "@/components/admin/ui/FileUpload";
import { useSubidaArchivos } from "@/components/admin/ui/useSubidaArchivos";
import { ESTADO_COSTO_LABELS, MONEDA_OPTIONS } from "@/lib/cobranza/constantes";
import {
  CERTEZAS,
  ETIQUETA_CERTEZA,
  ETIQUETA_TIPO_COSTO,
  TIPOS_COSTO,
  TIPOS_RECUPERABLES,
  esTipoCosto,
  tipoDesdeConcepto,
  type Certeza,
  type TipoCosto,
} from "@/lib/costos/tipos";
import { prorratear, type CostoLogisticaRow } from "@/lib/cobranza/logistica";
import { useToast } from "@/components/admin/Toast";
import SearchableSelect from "@/components/admin/SearchableSelect";
import { hoyAR } from "@/lib/fecha-ar";

export type EnvioOpcion = { id: string; numeroPI: string | null; numeroContenedor: string | null; cantidadUnidades: number };

const inputClass =
  "w-full rounded-lg border border-[#E5E5E5] px-3 py-2 text-sm text-[#1a1a1a] bg-white focus:outline-none focus:ring-2 focus:ring-[#D4B36A]";
const labelClass = "text-xs font-medium text-stone-500";

function hoyISODate(): string {
  return hoyAR(); // hoy en Argentina (en UTC, de 21 a 24 h ya es mañana)
}

type EstadoCosto = "pagado" | "pendiente" | "no_aplica";

export function etiquetaEnvio(e: { numeroPI: string | null; numeroContenedor: string | null }): string {
  return `${e.numeroPI ?? "Sin PI"} · ${e.numeroContenedor ?? "sin contenedor"}`;
}

/** Costo de logística internacional del envío completo (alta o edición).
 * Con "Prorratear" se divide en partes iguales entre las unidades del envío. */
export default function CostoLogisticaModal({
  envios,
  envioIdInicial,
  costo,
  unidades = [],
  documentos = [],
  onClose,
  onSaved,
}: {
  envios: EnvioOpcion[];
  envioIdInicial?: string;
  /** Si viene, se edita este costo. */
  costo?: CostoLogisticaRow;
  /** Casas del envío, para asignarles un costo entero (su mercadería, su instalación). */
  unidades?: { id: string; nombre: string }[];
  /** Documentos del envío, para elegir el documento de origen. */
  documentos?: { id: string; nombre: string }[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { showSuccess, showError } = useToast();
  const [envioId, setEnvioId] = useState(costo?.envioId ?? envioIdInicial ?? "");
  const tipoInicial: TipoCosto = costo ? (esTipoCosto(costo.tipo) ? costo.tipo : tipoDesdeConcepto(costo.concepto)) : "flete_maritimo";
  const [tipo, setTipo] = useState<TipoCosto>(tipoInicial);
  const [recuperable, setRecuperable] = useState(costo?.recuperable ?? TIPOS_RECUPERABLES.includes(tipoInicial));
  const [certeza, setCerteza] = useState<Certeza>(costo?.certeza === "estimado" || costo?.certeza === "cotizado" ? costo.certeza : "real");
  const [tipoCambio, setTipoCambio] = useState(costo?.tipoCambio ? String(costo.tipoCambio) : "");
  const [documentoId, setDocumentoId] = useState(costo?.documentoId ?? "");
  // Reparto: "" = según el tipo · "iguales" = partes iguales (guarda el prorrateo) · id de una casa.
  const [reparto, setReparto] = useState(
    costo?.prorrateado ? (costo.prorrateos.length === 1 && unidades.length > 1 ? costo.prorrateos[0].unidadId : "iguales") : "",
  );
  const [descripcion, setDescripcion] = useState(costo?.descripcion ?? "");
  const [moneda, setMoneda] = useState<"USD" | "ARS">(costo?.moneda === "ARS" ? "ARS" : "USD");
  const [importe, setImporte] = useState(costo ? String(costo.importe) : "");
  const [fecha, setFecha] = useState(costo ? costo.fecha.slice(0, 10) : hoyISODate());
  const [estado, setEstado] = useState<EstadoCosto>(costo?.estado === "pendiente" || costo?.estado === "no_aplica" ? costo.estado : "pagado");
  const comprobante = useSubidaArchivos();
  const [notas, setNotas] = useState(costo?.notas ?? "");
  const prorratearCosto = reparto === "iguales";
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const envio = envios.find((e) => e.id === envioId);
  const n = envio?.cantidadUnidades ?? 0;
  const partes = prorratear(Number(importe) || 0, Array.from({ length: n }, (_, i) => String(i)));

  function validar(): string | null {
    if (!envioId) return "Elegí un envío";
    if (!(Number(importe) > 0)) return "El importe debe ser mayor a 0";
    if (!fecha) return "Falta la fecha del pago";
    if (prorratearCosto && n === 0) return "El envío no tiene unidades para prorratear el costo";
    return null;
  }

  async function guardar() {
    const problema = validar();
    setError(problema);
    if (problema) return;
    setBusy(true);
    try {
      const form = new FormData();
      if (!costo) form.set("envioId", envioId);
      form.set("tipo", tipo);
      form.set("recuperable", String(recuperable));
      form.set("certeza", certeza);
      if (moneda === "ARS") form.set("tipoCambio", tipoCambio);
      form.set("documentoId", documentoId);
      form.set("asignarA", reparto && reparto !== "iguales" ? reparto : "");
      form.set("descripcion", descripcion.trim());
      form.set("moneda", moneda);
      form.set("importe", importe);
      form.set("fecha", fecha);
      form.set("estado", estado);
      form.set("notas", notas.trim());
      form.set("prorratear", String(prorratearCosto));
      const archivos = estado === "pagado" ? comprobante.archivos.map((file) => ({ campo: "comprobante", file })) : [];
      if (archivos.length) comprobante.empezar();
      const res = await enviarFormularioConArchivos({
        url: costo ? `/api/admin/logistica/${costo.id}` : "/api/admin/logistica",
        method: costo ? "PATCH" : "POST",
        form,
        archivos,
        destino: "logistica",
        entidadId: costo?.envioId ?? envioId,
        alProgresar: comprobante.alProgresar,
      });
      const json = res.json;
      comprobante.terminar(res.ok);
      if (!res.ok) {
        const mensaje = json.error ?? "No pudimos guardar el costo.";
        setError(mensaje);
        showError(mensaje);
        return;
      }
      showSuccess(costo ? "Costo actualizado" : "Costo de logística registrado");
      onSaved();
    } catch (err) {
      comprobante.terminar(false);
      const mensaje = mensajeDeError(err, "No pudimos guardar el costo. Probá de nuevo.");
      setError(mensaje);
      showError(mensaje);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="fixed inset-0 bg-black/30 z-40" onClick={onClose} />
      <div className="fixed inset-y-0 right-0 w-full max-w-lg bg-white shadow-2xl z-50 overflow-y-auto">
        <div className="p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sage-500 text-xs font-bold uppercase tracking-widest mb-1">Logística internacional</p>
              <h2 className="text-xl font-bold text-[#2F2F2F]">{costo ? "Editar costo de logística" : "Nuevo costo de logística"}</h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-stone-100 text-stone-500 text-xl leading-none"
            >
              ×
            </button>
          </div>

          {costo || envioIdInicial ? (
            <p className="text-sm text-stone-500">
              Envío: <strong className="text-[#2F2F2F]">{envio ? etiquetaEnvio(envio) : "—"}</strong>
            </p>
          ) : (
            <label className="block space-y-1">
              <span className={labelClass}>Envío</span>
              <SearchableSelect
                value={envioId}
                onChange={setEnvioId}
                placeholder="Buscar por PI o contenedor..."
                emptyText="Ningún envío coincide"
                options={envios.map((e) => ({
                  value: e.id,
                  label: `${etiquetaEnvio(e)} (${e.cantidadUnidades} unidad${e.cantidadUnidades === 1 ? "" : "es"})`,
                }))}
              />
            </label>
          )}

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className={labelClass}>Tipo de costo</span>
              <select
                value={tipo}
                onChange={(e) => {
                  const t = e.target.value as TipoCosto;
                  setTipo(t);
                  setRecuperable(TIPOS_RECUPERABLES.includes(t));
                }}
                className={inputClass}
              >
                {TIPOS_COSTO.map((t) => (
                  <option key={t} value={t}>
                    {ETIQUETA_TIPO_COSTO[t]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className={labelClass}>Descripción</span>
              <input value={descripcion} onChange={(e) => setDescripcion(e.target.value)} className={inputClass} placeholder="Opcional" />
            </label>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <label className="block space-y-1">
              <span className={labelClass}>Moneda</span>
              <select value={moneda} onChange={(e) => setMoneda(e.target.value as "USD" | "ARS")} className={inputClass}>
                {MONEDA_OPTIONS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className={labelClass}>Importe total</span>
              <input type="number" min="0" step="0.01" value={importe} onChange={(e) => setImporte(e.target.value)} className={inputClass} />
            </label>
            <label className="block space-y-1">
              <span className={labelClass}>Fecha de pago</span>
              <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className={inputClass} />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className={labelClass}>Certeza</span>
              <select value={certeza} onChange={(e) => setCerteza(e.target.value as Certeza)} className={inputClass}>
                {CERTEZAS.map((c) => (
                  <option key={c} value={c}>
                    {ETIQUETA_CERTEZA[c]}
                  </option>
                ))}
              </select>
            </label>
            {moneda === "ARS" ? (
              <label className="block space-y-1">
                <span className={labelClass}>Tipo de cambio (ARS por USD)</span>
                <input type="number" min="0" step="0.01" value={tipoCambio} onChange={(e) => setTipoCambio(e.target.value)} className={inputClass} placeholder="Vacío: el de referencia" />
              </label>
            ) : (
              <span />
            )}
          </div>

          <label className="flex items-center gap-2 text-sm text-[#2F2F2F]">
            <input type="checkbox" checked={recuperable} onChange={(e) => setRecuperable(e.target.checked)} />
            Recuperable (crédito fiscal: no entra en el costo para el precio)
          </label>

          {documentos.length > 0 && (
            <label className="block space-y-1">
              <span className={labelClass}>Documento de origen</span>
              <select value={documentoId} onChange={(e) => setDocumentoId(e.target.value)} className={inputClass}>
                <option value="">Sin documento</option>
                {documentos.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nombre}
                  </option>
                ))}
              </select>
            </label>
          )}

          <fieldset className="space-y-1">
            <legend className={labelClass}>Estado</legend>
            <div className="flex flex-wrap gap-2">
              {(["pagado", "pendiente", "no_aplica"] as const).map((e) => (
                <label
                  key={e}
                  className={`px-4 py-2 rounded-lg text-sm font-bold cursor-pointer transition-colors ${
                    estado === e ? "bg-[#2F2F2F] text-white" : "bg-white border border-[#E5E5E5] text-stone-600"
                  }`}
                >
                  <input type="radio" name="estado-costo" value={e} checked={estado === e} onChange={() => setEstado(e)} className="sr-only" />
                  {ESTADO_COSTO_LABELS[e]}
                </label>
              ))}
            </div>
          </fieldset>

          {estado === "pagado" && (
            <FileUpload
              label={`Comprobante ${costo?.comprobanteUrl ? "(reemplazar)" : "(opcional)"}`}
              tipos={TIPOS_MOVARA}
              {...comprobante.campo}
            />
          )}

          <label className="block space-y-1">
            <span className={labelClass}>Reparto entre las casas</span>
            <select value={reparto} onChange={(e) => setReparto(e.target.value)} className={inputClass} aria-label="Reparto entre las casas">
              <option value="">Según el tipo (tributos según el FOB, el resto en partes iguales)</option>
              <option value="iguales">Prorratear en partes iguales</option>
              {unidades.map((u) => (
                <option key={u.id} value={u.id}>
                  Asignado a {u.nombre}
                </option>
              ))}
            </select>
          </label>
          {prorratearCosto && (
            <p className="text-xs text-stone-500">
              {envio
                ? n > 0
                  ? `${moneda} ${(Number(importe) || 0).toLocaleString("es-AR")} ÷ ${n} unidad${n === 1 ? "" : "es"} = ${moneda} ${(partes[0]?.importe ?? 0).toLocaleString("es-AR")} c/u`
                  : "El envío no tiene unidades asignadas."
                : "Elegí un envío para ver el reparto."}
            </p>
          )}

          <label className="block space-y-1">
            <span className={labelClass}>Notas</span>
            <textarea value={notas} onChange={(e) => setNotas(e.target.value)} rows={2} className={inputClass} />
          </label>

          {error && <p className="text-xs text-red-600">{error}</p>}

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} className="px-4 py-2 text-sm font-bold text-stone-500 hover:text-stone-700">
              Cancelar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={guardar}
              className="px-4 py-2 bg-[#D4B36A] hover:bg-[#c1a257] disabled:opacity-50 text-[#2F2F2F] font-bold text-sm rounded-lg transition-colors"
            >
              {busy ? "Guardando…" : costo ? "Guardar cambios" : "Registrar costo"}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
