import Link from "next/link";
import { db } from "@/lib/db";
import { estadoEnvioColors, etiquetaEstadoEnvio, type EstadoEnvio } from "@/lib/envios/constantes";
import { nombreEnvio } from "@/lib/envios/codigo-envio";
import NuevoEnvioButton from "@/components/admin/NuevoEnvioButton";
import { formatearSoloFecha } from "@/lib/fecha-ar";

export const dynamic = "force-dynamic";

async function getEnvios() {
  return db.envio.findMany({
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { unidades: true } } },
  });
}

export default async function AdminEnviosPage() {
  const envios = await getEnvios();

  return (
    <div className="max-w-6xl mx-auto px-6 py-12">
      <div className="mb-8 flex items-start justify-between gap-4">
        <div>
          <p className="text-sage-500 text-xs font-bold uppercase tracking-widest mb-1">
            Panel MOVARA
          </p>
          <h1 className="text-2xl font-bold text-[#2F2F2F]">Envíos</h1>
        </div>
        <NuevoEnvioButton />
      </div>

      {envios.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E5E5E5] p-10 text-center text-stone-500 text-sm">
          Todavía no hay envíos cargados.
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#E5E5E5] overflow-hidden overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E5E5E5] text-left text-stone-500 text-xs uppercase tracking-wide">
                <th className="px-4 py-3 font-medium">Envío</th>
                <th className="px-4 py-3 font-medium">Estado</th>
                <th className="px-4 py-3 font-medium">PI</th>
                <th className="px-4 py-3 font-medium">Contenedor</th>
                <th className="px-4 py-3 font-medium">BL</th>
                <th className="px-4 py-3 font-medium">ETA</th>
                <th className="px-4 py-3 font-medium">Unidades</th>
                <th className="px-4 py-3 font-medium">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {envios.map((e) => {
                const contenedor = [e.tipoContenedor, e.numeroContenedor].filter(Boolean).join(" · ");
                return (
                  <tr key={e.id} className="border-b border-[#F0F0F0] last:border-0">
                    <td className="px-4 py-3 font-medium text-[#2F2F2F] whitespace-nowrap">
                      <Link href={`/admin/envios/${e.id}`} className="hover:underline">
                        {nombreEnvio(e)}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-1 rounded-full text-xs font-bold whitespace-nowrap ${estadoEnvioColors[e.estado as EstadoEnvio] ?? "bg-stone-100 text-stone-600"}`}>
                        {etiquetaEstadoEnvio(e.estado)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-stone-600">{e.numeroPI || "—"}</td>
                    <td className="px-4 py-3 text-stone-600">{contenedor || "—"}</td>
                    <td className="px-4 py-3 text-stone-600">{e.numeroBL || "—"}</td>
                    <td className="px-4 py-3 text-stone-600 whitespace-nowrap">
                      {e.fechaArriboEstimado ? formatearSoloFecha(e.fechaArriboEstimado) : "—"}
                    </td>
                    <td className="px-4 py-3 text-stone-600">{e._count.unidades}</td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/admin/envios/${e.id}`}
                        className="text-sage-600 hover:text-sage-700 font-medium"
                      >
                        Ver detalle
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
