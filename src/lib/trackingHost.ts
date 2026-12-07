/**
 * Dominios propios del rastreo (rastreo.<empresa>.com): en esos hosts la landing solo sirve la página del
 * rastreo. Todo lo demás (inicio, registro, partners, portal del repartidor…) responde 404, para que el dominio
 * de una empresa no muestre la web de Powip ni otras páginas.
 *
 * Hosts de Powip: `LANDING_MAIN_HOSTS` (separados por comas). Además siempre cuentan localhost, 127.0.0.1 y los
 * previews *.vercel.app. Con la variable vacía se usan powip.lat y www.powip.lat.
 */
const DEFAULT_MAIN_HOSTS = ["powip.lat", "www.powip.lat"];

export function hostnameOf(hostHeader: string | null | undefined): string {
  return (hostHeader ?? "").trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
}

export function isMainLandingHost(hostHeader: string | null | undefined, raw = process.env.LANDING_MAIN_HOSTS): boolean {
  const host = hostnameOf(hostHeader);
  if (!host) return true;
  if (host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host.endsWith(".vercel.app")) return true;
  const configured = (raw ?? "")
    .split(",")
    .map((item) => hostnameOf(item))
    .filter(Boolean);
  return (configured.length > 0 ? configured : DEFAULT_MAIN_HOSTS).includes(host);
}

/** Rutas que sí se sirven en un dominio propio: el rastreo y lo que la página necesita para cargar. */
export function isAllowedOnTrackingHost(pathname: string): boolean {
  return (
    pathname.startsWith("/rastreo/") ||
    pathname.startsWith("/_next/") ||
    pathname === "/icon.jpeg" ||
    pathname === "/favicon.ico" ||
    pathname === "/robots.txt"
  );
}
