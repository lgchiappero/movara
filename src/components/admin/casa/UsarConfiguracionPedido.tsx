"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/admin/Toast";

/** "Usar esta configuración para un pedido nuevo": elige el cliente y crea un
 * pedido nuevo con la misma configuración. La unidad no cambia. */
export default function UsarConfiguracionPedido({ unidadId, clientes }: { unidadId: string; clientes: { id: string; nombre: string }[] }) {
  const router = useRouter();
  const { showError } = useToast();
  const [clienteId, setClienteId] = useState("");
  const [creando, setCreando] = useState(false);

  async function crear() {
    if (!clienteId) return;
    setCreando(true);
    try {
      const res = await fetch(`/api/admin/unidades/${unidadId}/pedido`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clienteId }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.id) {
        showError(json?.error ?? "No pudimos crear el pedido.");
        return;
      }
      router.push(`/admin/configuraciones/${json.id}`);
    } catch {
      showError("No pudimos crear el pedido. Probá de nuevo.");
    } finally {
      setCreando(false);
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-[#E5E5E5] p-5 space-y-3">
      <h2 className="text-sm font-bold uppercase tracking-widest text-sage-600">Usar esta configuración para un pedido nuevo</h2>
      <p className="text-sm text-stone-500">Se crea un pedido nuevo, editable, con el mismo modelo, materiales, extras y ficha. Esta unidad no cambia.</p>
      <div className="flex flex-wrap gap-2 items-end">
        <label className="block space-y-1.5 flex-1 min-w-[220px]">
          <span className="text-sm font-medium text-[#2F2F2F]">Cliente del pedido</span>
          <select
            className="w-full rounded-lg border border-[#E5E5E5] px-3 py-2 text-sm text-[#2F2F2F] bg-white"
            value={clienteId}
            onChange={(e) => setClienteId(e.target.value)}
          >
            <option value="">Elegí un cliente</option>
            {clientes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={!clienteId || creando}
          onClick={crear}
          className="px-4 py-2.5 bg-[#2F2F2F] text-white font-bold text-sm rounded-xl hover:bg-[#1a1a1a] disabled:opacity-50"
        >
          {creando ? "Creando..." : "Usar esta configuración para un pedido nuevo"}
        </button>
      </div>
    </div>
  );
}
