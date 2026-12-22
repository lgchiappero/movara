export const adminRoles = ["admin", "vendedor"] as const;
export type AdminRole = (typeof adminRoles)[number];

/** Rutas (páginas o API) fuera del alcance del rol "vendedor" — todo lo
 * demás bajo /admin queda permitido (dashboard, leads, pedidos). */
const ADMIN_ONLY_PREFIXES = [
  "/admin/usuarios",
  "/admin/contenido",
  "/admin/modelos",
  "/admin/configuracion",
  // Datos financieros: costos, pagos, cobranza, rentabilidad y parámetros.
  "/admin/pagos",
  "/admin/cobranza",
  "/admin/costos",
];
const ADMIN_ONLY_API_PREFIXES = [
  "/api/admin/usuarios",
  "/api/admin/logistica",
  "/api/admin/cobranza",
  "/api/admin/costos",
];

/** True si `pathname` es exactamente `prefix` o un subpath de `prefix`.
 * Un `startsWith` simple confundiría "/admin/configuracion" con
 * "/admin/configuraciones" (pedidos) — comparten prefijo de caracteres
 * pero son rutas completamente distintas. */
function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function isAllowedForRole(rol: AdminRole, pathname: string): boolean {
  if (rol === "admin") return true;
  const restricted = [...ADMIN_ONLY_PREFIXES, ...ADMIN_ONLY_API_PREFIXES];
  return !restricted.some((prefix) => matchesPrefix(pathname, prefix));
}

/** Gate de "solo admin puede eliminar" — a diferencia de
 * isAllowedForRole (que bloquea rutas/páginas enteras), esto se usa
 * botón por botón: la página sigue siendo visible para "vendedor", solo
 * el botón de Eliminar no. */
export function isAdmin(rol: string): boolean {
  return rol === "admin";
}
