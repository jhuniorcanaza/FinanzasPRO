import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/onboarding",
  "/accounts",
  "/transactions",
  "/categories",
  "/resale",
  "/goals",
  "/bills",
  "/reminders",
  "/debts",
  "/upgrade",
  "/admin",
];

function buildPublicRedirectUrl(request: NextRequest, targetPath: string): URL {
  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  if (forwardedHost) {
    const forwardedProto =
      request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
      "https";
    return new URL(targetPath, `${forwardedProto}://${forwardedHost}`);
  }
  const cloned = request.nextUrl.clone();
  cloned.pathname = targetPath;
  cloned.search = "";
  return cloned;
}

export async function updateSession(request: NextRequest) {
  const supabaseResponse = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return supabaseResponse;
  }

  const pathname = request.nextUrl.pathname;
  const isProtected = PROTECTED_PREFIXES.some((prefix) =>
    pathname.startsWith(prefix),
  );
  const isAuthRoute = pathname === "/login" || pathname === "/register";

  // Evita llamadas remotas en prefetches de Link y páginas públicas sin sesión
  if (
    request.headers.get("next-router-prefetch") ||
    request.headers.get("purpose") === "prefetch"
  ) {
    return supabaseResponse;
  }

  const hasAuthCookie = request.cookies
    .getAll()
    .some((cookie) => cookie.name.startsWith("sb-"));

  if (!hasAuthCookie) {
    if (isProtected) {
      return NextResponse.redirect(buildPublicRedirectUrl(request, "/login"));
    }
    return supabaseResponse;
  }

  if (!isProtected && !isAuthRoute) {
    return supabaseResponse;
  }

  // En modo lectura no re-emitimos cabeceras Set-Cookie grandes desde el servidor
  // para evitar errores 502 (proxy_buffer_size 4k) en Nginx; el cliente web de
  // Supabase refresca las cookies directamente en el navegador.
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll() {
        // Manejado del lado del navegador por createBrowserClient
      },
    },
  });

  // getSession lee y refresca localmente sin penalizar cada navegación interna;
  // la validación criptográfica real siempre la aplica el backend + RLS.
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session && isProtected) {
    return NextResponse.redirect(buildPublicRedirectUrl(request, "/login"));
  }

  if (session && isAuthRoute) {
    return NextResponse.redirect(buildPublicRedirectUrl(request, "/dashboard"));
  }

  return supabaseResponse;
}
