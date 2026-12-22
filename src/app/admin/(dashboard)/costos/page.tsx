import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getAdminUser } from "@/lib/admin/current-user";
import { isAdmin } from "@/lib/admin/roles";
import { obtenerParametros } from "@/lib/costos/envio-db";
import ParametrosCostosForm from "@/components/admin/costos/ParametrosCostosForm";

export const dynamic = "force-dynamic";

/** Parámetros de costos y precios. Solo administrador (ruta en
 * ADMIN_ONLY_PREFIXES: el proxy redirige al vendedor). */
export default async function CostosParametrosPage() {
  // Además del proxy: un vendedor no llega a leer los parámetros.
  const sesion = await getAdminUser();
  if (!sesion || !isAdmin(sesion.rol)) notFound();
  const parametros = await obtenerParametros(db);
  return (
    <div className="max-w-3xl mx-auto px-6 py-12 space-y-6">
      <div>
        <p className="text-sage-500 text-xs font-bold uppercase tracking-widest mb-1">Panel MOVARA</p>
        <h1 className="text-2xl font-bold text-[#2F2F2F]">Parámetros de costos y precios</h1>
        <p className="text-sm text-stone-500 mt-1">
          Tasas de importación y de venta, margen objetivo, estimados para los costos que todavía no tienen línea real o cotizada, y el precio de
          lista base por modelo. Se usan en el costo y el precio de cada casa.
        </p>
      </div>
      <ParametrosCostosForm initial={parametros} />
    </div>
  );
}
