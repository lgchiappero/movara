import { porcentajes, type ResultadoUnidad } from "@/lib/costos/calculo";
import { ETIQUETA_TIPO_COSTO, ETIQUETA_CERTEZA, TIPOS_COSTO, type Certeza } from "@/lib/costos/tipos";
import type { PrecioLista } from "@/lib/costos/precio-lista";

const usd = (n: number | null | undefined) =>
  n == null ? "—" : `USD ${n.toLocaleString("es-AR", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
const pct = (n: number | null | undefined) => (n == null ? "—" : `${n.toLocaleString("es-AR", { maximumFractionDigits: 1 })} %`);

const COLOR_CERTEZA: Record<Certeza, string> = {
  estimado: "bg-amber-100 text-amber-800",
  cotizado: "bg-blue-100 text-blue-800",
  real: "bg-emerald-100 text-emerald-800",
};

export type FilaCostoPrecio = { resultado: ResultadoUnidad; nombre: string; precioLista: PrecioLista | null };

/** Cuadro de costo y precio por casa (solo administrador): costo no
 * recuperable, recuperable y total, cuánto es estimado / cotizado / real,
 * precio de lista, mínimo y objetivo, y la ganancia y el margen contra el
 * precio de lista y el pactado. Debajo, el detalle por tipo de costo. */
export default function CostoPrecioTabla({
  filas,
  titulo = "Costo y precio por casa",
  tipoCambio,
}: {
  filas: FilaCostoPrecio[];
  titulo?: string;
  /** Tipo de cambio de referencia usado para los pesos sin TC propio (texto). */
  tipoCambio?: string;
}) {
  return (
    <section className="bg-white rounded-2xl border border-[#E5E5E5] p-5 space-y-4" aria-label={titulo}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold uppercase tracking-widest text-sage-600">{titulo}</h2>
        <span className="px-2 py-1 rounded-full text-xs font-bold bg-red-100 text-red-700">Solo administrador</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[#E5E5E5] text-left text-stone-500 text-xs uppercase tracking-wide">
              <th className="px-3 py-2 font-medium">Casa</th>
              <th className="px-3 py-2 font-medium">FOB</th>
              <th className="px-3 py-2 font-medium">No recuperable</th>
              <th className="px-3 py-2 font-medium">Recuperable</th>
              <th className="px-3 py-2 font-medium">Total desembolsado</th>
              <th className="px-3 py-2 font-medium">Estimado / cotizado / real</th>
              <th className="px-3 py-2 font-medium">Precio de lista</th>
              <th className="px-3 py-2 font-medium">Precio mínimo</th>
              <th className="px-3 py-2 font-medium">Precio objetivo</th>
              <th className="px-3 py-2 font-medium">Ganancia (lista)</th>
              <th className="px-3 py-2 font-medium">Ganancia (pactado)</th>
            </tr>
          </thead>
          <tbody>
            {filas.map(({ resultado: r, nombre, precioLista }) => {
              const p = porcentajes(r.porCerteza);
              return (
                <tr key={r.unidadId} className="border-b border-[#F0F0F0] last:border-0 align-top" data-testid={`costo-${r.unidadId}`}>
                  <td className="px-3 py-2 font-medium text-[#2F2F2F] whitespace-nowrap">{nombre}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{usd(r.fob)}</td>
                  <td className="px-3 py-2 whitespace-nowrap font-bold" data-testid="no-recuperable">{usd(r.noRecuperable)}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{usd(r.recuperable)}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{usd(r.total)}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-xs">
                    <span className={`px-1.5 py-0.5 rounded ${COLOR_CERTEZA.estimado}`}>{pct(p.estimado)}</span>{" "}
                    <span className={`px-1.5 py-0.5 rounded ${COLOR_CERTEZA.cotizado}`}>{pct(p.cotizado)}</span>{" "}
                    <span className={`px-1.5 py-0.5 rounded ${COLOR_CERTEZA.real}`}>{pct(p.real)}</span>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {usd(precioLista?.total)}
                    {precioLista && precioLista.extras.length > 0 && (
                      <span className="block text-xs text-stone-400">
                        Base {usd(precioLista.base)} + {precioLista.extras.map((e) => `${e.nombre} ${usd(e.precio)}`).join(" + ")}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">{usd(r.precioMinimo)}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{usd(r.precioObjetivo)}</td>
                  <td className="px-3 py-2 whitespace-nowrap" data-testid="ganancia-lista">
                    {usd(r.conPrecioLista?.ganancia)}
                    {r.conPrecioLista && <span className="block text-xs text-stone-400">margen {pct((r.conPrecioLista.margen ?? 0) * 100)}</span>}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {r.conPrecioPactado ? (
                      <>
                        {usd(r.conPrecioPactado.ganancia)}
                        <span className="block text-xs text-stone-400">
                          a {usd(r.conPrecioPactado.precio)} · margen {pct((r.conPrecioPactado.margen ?? 0) * 100)}
                        </span>
                      </>
                    ) : (
                      <span className="text-stone-400">Sin precio pactado</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-stone-500">
        Precios con IVA. Mínimo = costo no recuperable llevado a precio con IVA de venta e IIBB; objetivo = lo mismo con el margen objetivo. La
        ganancia descuenta IVA de venta e IIBB del precio. Lo{" "}
        <span className={`px-1 rounded ${COLOR_CERTEZA.estimado}`}>estimado</span> sale de los parámetros: se reemplaza al cargar la línea real o
        cotizada.
        {tipoCambio && <span className="block mt-1">Pesos sin tipo de cambio propio: {tipoCambio}.</span>}
      </p>
      {filas.map(({ resultado: r, nombre }) => (
        <details key={r.unidadId} className="rounded-xl border border-[#F0F0F0] p-3">
          <summary className="cursor-pointer text-sm font-medium text-[#2F2F2F]">Detalle por tipo de costo · {nombre}</summary>
          <table className="w-full text-sm mt-2">
            <tbody>
              {TIPOS_COSTO.flatMap((tipo) => {
                const partes = r.partes.filter((x) => x.tipo === tipo);
                if (!partes.length) return [];
                const total = partes.reduce((a, x) => a + x.usd, 0);
                const certezas = [...new Set(partes.map((x) => x.certeza))];
                return [
                  <tr key={tipo} className="border-b border-[#F7F7F7] last:border-0">
                    <td className="py-1 pr-3">{ETIQUETA_TIPO_COSTO[tipo]}</td>
                    <td className="py-1 pr-3 whitespace-nowrap">{usd(total)}</td>
                    <td className="py-1 pr-3 text-xs text-stone-500">{partes[0].recuperable ? "Recuperable" : "No recuperable"}</td>
                    <td className="py-1 text-xs">
                      {certezas.map((c) => (
                        <span key={c} className={`mr-1 px-1.5 py-0.5 rounded ${COLOR_CERTEZA[c]}`}>
                          {ETIQUETA_CERTEZA[c]}
                        </span>
                      ))}
                    </td>
                  </tr>,
                ];
              })}
            </tbody>
          </table>
        </details>
      ))}
    </section>
  );
}
