import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

type CookieToSet = {
  name: string;
  value: string;
  options: CookieOptions;
};

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/onboarding",
  "/accounts",
  "/transactions",
  "/categories",
  "/resale",
  "/goals",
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
  let supabaseResponse = NextResponse.next({ request });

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

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: CookieToSet[]) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value),
        );
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options),
        );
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
