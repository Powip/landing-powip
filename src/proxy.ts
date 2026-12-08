import { NextResponse, type NextRequest } from "next/server";
import { isAllowedOnTrackingHost, isMainLandingHost } from "@/lib/trackingHost";

/** Dominio propio de una empresa: solo el rastreo (ver src/lib/trackingHost.ts). En powip.lat no cambia nada. */
export function proxy(request: NextRequest) {
  if (isMainLandingHost(request.headers.get("host"))) return NextResponse.next();
  const { pathname } = request.nextUrl;
  if (pathname === "/robots.txt") {
    return new NextResponse("User-agent: *\nDisallow: /\n", { headers: { "Content-Type": "text/plain" } });
  }
  if (isAllowedOnTrackingHost(pathname)) {
    const response = NextResponse.next();
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    return response;
  }
  return new NextResponse("Página no encontrada", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
