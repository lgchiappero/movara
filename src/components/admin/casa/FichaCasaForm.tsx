"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/admin/Toast";
import { ADMIN_EXTRAS } from "@/data/admin-extras";
import { MATERIAL_CATEGORY_GROUPS } from "@/data/material-catalog";
import { materialesTextoKeys } from "@/lib/validators/admin-pedido-espacio";
import {
  BALCONES,
  ETIQUETA_BALCON,
  ETIQUETA_FORMA_COCINA,
  ETIQUETA_INODORO,
  ETIQUETA_REVESTIMIENTO,
  FORMAS_COCINA,
  INODOROS,
  REVESTIMIENTOS,
  type FichaEntrada as Ficha,
  type ValorEntrada as Valor,
} from "@/lib/casa/ficha";
import { ESTADOS_COMERCIALES, ETIQUETA_ESTADO_COMERCIAL, puedeCambiarEstadoComercial, type EstadoComercial } from "@/lib/casa/configuracion";

const inputClass =
  "w-full rounded-lg border border-[#E5E5E5] px-3 py-2 text-sm text-[#2F2F2F] bg-white focus:outline-none focus:ring-2 focus:ring-sage-500";
const labelClass = "text-sm font-medium text-[#2F2F2F]";
const tituloClass = "text-xs font-bold uppercase tracking-widest text-stone-400";

const MATERIALES_LABELS: Record<(typeof materialesTextoKeys)[number], string> = {
  exterior: "Apariencia exterior",
  piso: "Piso",
  panelesBano: "Paneles de baño",
  puertaBano: "Puerta de baño",
  cocina: "Cocina",
  mesada: "Mesada",
  puertaPrincipal: "Puerta principal",
  ventanas: "Ventanas",
};

const ETIQUETA_AISLACION = { techo: "Aislación de techo", paredes: "Aislación de paredes", tabiques: "Aislación de tabiques", piso: "Aislación de piso" } as const;

/** Opciones del catálogo de un selector, para sugerir al escribir. */
function opcionesCatalogo(key: string): { id: string; label: string }[] {
  return MATERIAL_CATEGORY_GROUPS.flatMap((g) => g.selectors.filter((s) => s.key === key).flatMap((s) => s.options.map((o) => ({ id: o.id, label: o.label }))));
}

type Props = {
  /** PATCH al que se manda la ficha. */
  endpoint: string;
  /** unidad: ficha + materiales, extras y estado comercial · pedido: solo la ficha. */
  modo: "unidad" | "pedido";
  initial: {
    ficha: Ficha;
    materiales?: Record<string, string | null>;
    upgrades?: string[];
    estadoComercial?: string;
  };
  /** Sin rol admin no se puede marcar "vendida" ni sacarla de vendida (el servidor también lo exige). */
  esAdmin?: boolean;
};

/** Ficha y configuración de una casa (unidad o pedido, el mismo formato). */
export default function FichaCasaForm({ endpoint, modo, initial, esAdmin = false }: Props) {
  const router = useRouter();
  const { showSuccess, showError } = useToast();
  const [ficha, setFicha] = useState<Ficha>(initial.ficha);
  const [materiales, setMateriales] = useState<Record<string, string>>(
    Object.fromEntries(Object.entries(initial.materiales ?? {}).map(([k, v]) => [k, v ?? ""])),
  );
  const [upgrades, setUpgrades] = useState<Set<string>>(new Set(initial.upgrades ?? []));
  const [estadoComercial, setEstadoComercial] = useState<EstadoComercial>(
    (ESTADOS_COMERCIALES as readonly string[]).includes(initial.estadoComercial ?? "") ? (initial.estadoComercial as EstadoComercial) : "disponible",
  );
  const [aCompletarTexto, setACompletarTexto] = useState((initial.ficha.aCompletar ?? []).join(", "));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Cambia una sección de la ficha. */
  function seccion<K extends keyof Ficha>(k: K, cambios: Partial<NonNullable<Ficha[K]>>) {
    setFicha((f) => ({ ...f, [k]: { ...((f[k] as object) ?? {}), ...cambios } }));
  }

  async function guardar() {
    setError(null);
    setGuardando(true);
    const fichaFinal: Ficha = {
      ...ficha,
      aCompletar: aCompletarTexto
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    };
    const body =
      modo === "unidad"
        ? { ficha: fichaFinal, materiales: Object.fromEntries(Object.entries(materiales).map(([k, v]) => [k, v.trim() || null])), upgrades: [...upgrades], estadoComercial }
        : { ficha: fichaFinal };
    try {
      const res = await fetch(endpoint, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        const issue = json?.details?.[0];
        const message = issue ? `${json.error}: ${issue.path?.join(".")} — ${issue.message}` : (json?.error ?? "No pudimos guardar la ficha.");
        setError(message);
        showError(message);
        return;
      }
      showSuccess();
      router.refresh();
    } catch {
      setError("No pudimos guardar la ficha. Probá de nuevo.");
      showError("No pudimos guardar la ficha. Probá de nuevo.");
    } finally {
      setGuardando(false);
    }
  }

  const ventanas = ficha.aberturas?.ventanas ?? [];

  return (
    <div className="bg-white rounded-2xl border border-[#E5E5E5] p-5 space-y-6" aria-label="Ficha y configuración">
      <h2 className="text-sm font-bold uppercase tracking-widest text-sage-600">Ficha y configuración</h2>

      {modo === "unidad" && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label className="block space-y-1.5">
              <span className={labelClass}>Estado comercial</span>
              <select className={inputClass} value={estadoComercial} onChange={(e) => setEstadoComercial(e.target.value as EstadoComercial)}>
                {ESTADOS_COMERCIALES.map((e) => (
                  <option key={e} value={e} disabled={!puedeCambiarEstadoComercial(esAdmin, initial.estadoComercial ?? "disponible", e)}>
                    {ETIQUETA_ESTADO_COMERCIAL[e]}
                  </option>
                ))}
              </select>
            </label>
            {!esAdmin && <p className="text-xs text-stone-500">Marcarla vendida, o sacarla de vendida, lo hace un administrador.</p>}
          </div>
          <CampoValor label="Modelo de fábrica" valor={ficha.modeloFabrica} onChange={(v) => setFicha((f) => ({ ...f, modeloFabrica: v }))} />
        </div>
      )}
      {modo === "pedido" && (
        <CampoValor label="Modelo de fábrica" valor={ficha.modeloFabrica} onChange={(v) => setFicha((f) => ({ ...f, modeloFabrica: v }))} />
      )}

      {modo === "unidad" && (
        <div className="space-y-3">
          <p className={tituloClass}>Opciones del configurador</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {materialesTextoKeys.map((key) => (
              <div key={key}>
                <label className="block space-y-1.5">
                  <span className={labelClass}>{MATERIALES_LABELS[key]}</span>
                  <input
                    className={inputClass}
                    list={`catalogo-${key}`}
                    value={materiales[key] ?? ""}
                    onChange={(e) => setMateriales((m) => ({ ...m, [key]: e.target.value }))}
                    placeholder="Opción del catálogo o texto"
                  />
                </label>
                <datalist id={`catalogo-${key}`}>
                  {opcionesCatalogo(key).map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </datalist>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {ADMIN_EXTRAS.map((extra) => (
              <label key={extra.key} className="flex items-center gap-2 text-sm text-[#2F2F2F]">
                <input
                  type="checkbox"
                  checked={upgrades.has(extra.key)}
                  onChange={(e) =>
                    setUpgrades((u) => {
                      const n = new Set(u);
                      if (e.target.checked) n.add(extra.key);
                      else n.delete(extra.key);
                      return n;
                    })
                  }
                />
                {extra.label}
              </label>
            ))}
          </div>
        </div>
      )}

      <Bloque titulo="Exterior">
        <CampoValor label="Color de paneles" valor={ficha.exterior?.colorPaneles} onChange={(v) => seccion("exterior", { colorPaneles: v })} />
        <CampoValor label="Color de marcos / bordes" valor={ficha.exterior?.colorMarcos} onChange={(v) => seccion("exterior", { colorMarcos: v })} />
        <CampoOpcion
          label="Revestimiento"
          valor={ficha.exterior?.revestimiento ?? null}
          opciones={REVESTIMIENTOS.map((r) => [r, ETIQUETA_REVESTIMIENTO[r]])}
          onChange={(v) => seccion("exterior", { revestimiento: v as (typeof REVESTIMIENTOS)[number] | null })}
        />
      </Bloque>

      <Bloque titulo="Piso e interior">
        <CampoValor label="Tipo de piso" valor={ficha.piso?.tipo} onChange={(v) => seccion("piso", { tipo: v })} />
        <CampoValor label="Color de piso" valor={ficha.piso?.color} onChange={(v) => seccion("piso", { color: v })} />
        <CampoValor label="Cielorraso" valor={ficha.interior?.cielorraso} onChange={(v) => seccion("interior", { cielorraso: v })} />
        <CampoValor label="Paredes interiores" valor={ficha.interior?.paredes} onChange={(v) => seccion("interior", { paredes: v })} />
      </Bloque>

      <Bloque titulo="Cocina">
        <CampoOpcion
          label="Forma"
          valor={ficha.cocina?.forma ?? null}
          opciones={FORMAS_COCINA.map((f) => [f, ETIQUETA_FORMA_COCINA[f]])}
          onChange={(v) => seccion("cocina", { forma: v as (typeof FORMAS_COCINA)[number] | null })}
        />
        <CampoValor label="Color de muebles" valor={ficha.cocina?.colorMuebles} onChange={(v) => seccion("cocina", { colorMuebles: v })} />
        <CampoValor label="Color de mesada" valor={ficha.cocina?.colorMesada} onChange={(v) => seccion("cocina", { colorMesada: v })} />
        <CampoValor label="Bacha" valor={ficha.cocina?.bacha} onChange={(v) => seccion("cocina", { bacha: v })} />
        <CampoSiNo label="Alacena" valor={ficha.cocina?.alacena} onChange={(v) => seccion("cocina", { alacena: v })} />
      </Bloque>

      <Bloque titulo="Baño">
        <CampoOpcion
          label="Amoblamiento"
          valor={ficha.bano?.amoblamiento ? String(ficha.bano.amoblamiento) : null}
          opciones={[1, 2, 3, 4].map((n) => [String(n), `Opción ${n}`])}
          onChange={(v) => seccion("bano", { amoblamiento: v ? Number(v) : null })}
        />
        <CampoValor label="Puerta" valor={ficha.bano?.puerta} onChange={(v) => seccion("bano", { puerta: v })} />
        <CampoOpcion
          label="Inodoro"
          valor={ficha.bano?.inodoro ?? null}
          opciones={INODOROS.map((i) => [i, ETIQUETA_INODORO[i]])}
          onChange={(v) => seccion("bano", { inodoro: v as (typeof INODOROS)[number] | null })}
        />
        <CampoSiNo label="Bañera" valor={ficha.bano?.banera} onChange={(v) => seccion("bano", { banera: v })} />
      </Bloque>

      <div className="space-y-3">
        <p className={tituloClass}>Aberturas</p>
        {ventanas.map((v, i) => (
          <div key={i} className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-end">
            <CampoNumero label="Cantidad" valor={v.cantidad} onChange={(n) => seccion("aberturas", { ventanas: ventanas.map((x, j) => (j === i ? { ...x, cantidad: n ?? 1 } : x)) })} />
            <CampoNumero label="Ancho (mm)" valor={v.anchoMm} onChange={(n) => seccion("aberturas", { ventanas: ventanas.map((x, j) => (j === i ? { ...x, anchoMm: n ?? 1 } : x)) })} />
            <CampoNumero label="Alto (mm)" valor={v.altoMm} onChange={(n) => seccion("aberturas", { ventanas: ventanas.map((x, j) => (j === i ? { ...x, altoMm: n ?? 1 } : x)) })} />
            <label className="block space-y-1.5">
              <span className={labelClass}>Ubicación</span>
              <input className={inputClass} value={v.ubicacion ?? ""} onChange={(e) => seccion("aberturas", { ventanas: ventanas.map((x, j) => (j === i ? { ...x, ubicacion: e.target.value } : x)) })} />
            </label>
            <button type="button" className="text-xs font-bold text-red-600 py-2" onClick={() => seccion("aberturas", { ventanas: ventanas.filter((_, j) => j !== i) })}>
              Quitar ventana
            </button>
          </div>
        ))}
        <button
          type="button"
          className="text-sm font-medium text-sage-600 hover:text-sage-700"
          onClick={() => seccion("aberturas", { ventanas: [...ventanas, { cantidad: 1, anchoMm: 930, altoMm: 930 }] })}
        >
          + Agregar ventanas
        </button>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className="block space-y-1.5">
            <span className={labelClass}>Detalle de ventanas</span>
            <input className={inputClass} placeholder="DVH con RPT y mosquitero" value={ficha.aberturas?.detalleVentanas ?? ""} onChange={(e) => seccion("aberturas", { detalleVentanas: e.target.value })} />
          </label>
          <CampoValor label="Puerta de entrada" valor={ficha.aberturas?.puertaEntrada} onChange={(v) => seccion("aberturas", { puertaEntrada: v })} />
          <CampoValor label="Color de carpintería" valor={ficha.aberturas?.colorCarpinteria} onChange={(v) => seccion("aberturas", { colorCarpinteria: v })} />
        </div>
      </div>

      <Bloque titulo="Aislación">
        {(["techo", "paredes", "tabiques", "piso"] as const).map((k) => (
          <div key={k} className="grid grid-cols-3 gap-2">
            <label className="block space-y-1.5 col-span-2">
              <span className={labelClass}>{ETIQUETA_AISLACION[k]}</span>
              <input
                className={inputClass}
                placeholder="Material"
                value={ficha.aislacion?.[k]?.material ?? ""}
                onChange={(e) => seccion("aislacion", { [k]: { ...ficha.aislacion?.[k], material: e.target.value } })}
              />
            </label>
            <CampoNumero
              label="mm"
              valor={ficha.aislacion?.[k]?.espesorMm ?? null}
              onChange={(n) => seccion("aislacion", { [k]: { ...ficha.aislacion?.[k], espesorMm: n } })}
            />
          </div>
        ))}
      </Bloque>

      <Bloque titulo="Extras">
        <CampoOpcion
          label="Balcón"
          valor={ficha.extras?.balcon ?? null}
          opciones={BALCONES.map((b) => [b, ETIQUETA_BALCON[b]])}
          onChange={(v) => seccion("extras", { balcon: v as (typeof BALCONES)[number] | null })}
        />
        <CampoSiNo label="Sobretecho del balcón" valor={ficha.extras?.balconSobretecho} onChange={(v) => seccion("extras", { balconSobretecho: v })} />
        <CampoSiNo label="Galería" valor={ficha.extras?.galeria} onChange={(v) => seccion("extras", { galeria: v })} />
        <CampoSiNo label="Dos aguas" valor={ficha.extras?.dosAguas} onChange={(v) => seccion("extras", { dosAguas: v })} />
        <CampoSiNo label="Pared de vidrio" valor={ficha.extras?.paredVidrio} onChange={(v) => seccion("extras", { paredVidrio: v })} />
        <label className="block space-y-1.5">
          <span className={labelClass}>Otros extras</span>
          <input className={inputClass} value={ficha.extras?.otros ?? ""} onChange={(e) => seccion("extras", { otros: e.target.value })} />
        </label>
      </Bloque>

      <Bloque titulo="Equipamiento">
        <CampoValor label="Calefón" valor={ficha.equipamiento?.calefon} onChange={(v) => seccion("equipamiento", { calefon: v })} />
        <CampoNumero label="Palancas hidráulicas" valor={ficha.equipamiento?.palancasHidraulicas ?? null} onChange={(n) => seccion("equipamiento", { palancasHidraulicas: n })} />
        <CampoValor label="Eléctrico" valor={ficha.equipamiento?.electrico} onChange={(v) => seccion("equipamiento", { electrico: v })} />
      </Bloque>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="block space-y-1.5">
          <span className={labelClass}>A completar</span>
          <input className={inputClass} placeholder="Separado por comas: cielorraso, fotos…" value={aCompletarTexto} onChange={(e) => setACompletarTexto(e.target.value)} />
        </label>
        <label className="block space-y-1.5">
          <span className={labelClass}>Notas de la ficha</span>
          <textarea className={inputClass} rows={2} value={ficha.notas ?? ""} onChange={(e) => setFicha((f) => ({ ...f, notas: e.target.value }))} />
        </label>
      </div>

      {error && <p className="text-xs text-red-600">{error}</p>}
      <button
        type="button"
        disabled={guardando}
        onClick={guardar}
        className="w-full py-3 bg-sage-500 hover:bg-sage-600 disabled:opacity-60 text-[#2F2F2F] font-bold text-sm rounded-xl transition-colors"
      >
        {guardando ? "Guardando..." : "Guardar ficha"}
      </button>
    </div>
  );
}

function Bloque({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="space-y-3">
      <p className={tituloClass}>{titulo}</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">{children}</div>
    </div>
  );
}

/** Valor + código de proveedor + "a confirmar". */
function CampoValor({ label, valor, onChange }: { label: string; valor: Valor | undefined; onChange: (v: Valor) => void }) {
  const v = valor ?? {};
  return (
    <fieldset className="space-y-1.5">
      <legend className={labelClass}>{label}</legend>
      <div className="flex gap-2">
        <input aria-label={label} className={inputClass} value={v.valor ?? ""} onChange={(e) => onChange({ ...v, valor: e.target.value })} />
        <input
          aria-label={`${label} — código`}
          className={`${inputClass} max-w-[7rem]`}
          placeholder="Código"
          value={v.codigo ?? ""}
          onChange={(e) => onChange({ ...v, codigo: e.target.value })}
        />
      </div>
      <label className="flex items-center gap-1.5 text-xs text-stone-500">
        <input type="checkbox" aria-label={`${label} — a confirmar`} checked={!!v.aConfirmar} onChange={(e) => onChange({ ...v, aConfirmar: e.target.checked })} />
        A confirmar
      </label>
    </fieldset>
  );
}

function CampoOpcion({ label, valor, opciones, onChange }: { label: string; valor: string | null; opciones: [string, string][]; onChange: (v: string | null) => void }) {
  return (
    <label className="block space-y-1.5">
      <span className={labelClass}>{label}</span>
      <select className={inputClass} value={valor ?? ""} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">—</option>
        {opciones.map(([v, t]) => (
          <option key={v} value={v}>
            {t}
          </option>
        ))}
      </select>
    </label>
  );
}

function CampoSiNo({ label, valor, onChange }: { label: string; valor: boolean | null | undefined; onChange: (v: boolean | null) => void }) {
  return (
    <CampoOpcion
      label={label}
      valor={valor == null ? null : valor ? "si" : "no"}
      opciones={[
        ["si", "Sí"],
        ["no", "No"],
      ]}
      onChange={(v) => onChange(v == null ? null : v === "si")}
    />
  );
}

function CampoNumero({ label, valor, onChange }: { label: string; valor: number | null; onChange: (n: number | null) => void }) {
  return (
    <label className="block space-y-1.5">
      <span className={labelClass}>{label}</span>
      <input
        type="number"
        min={0}
        className={inputClass}
        value={valor ?? ""}
        onChange={(e) => onChange(e.target.value === "" ? null : Math.round(Number(e.target.value)))}
      />
    </label>
  );
}
