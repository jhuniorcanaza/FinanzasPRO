"use client";

import Link from "next/link";
import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AlertCircle, Loader2 } from "lucide-react";
import { FinlyLogo } from "@/components/brand/FinlyLogo";
import { createClient } from "@/lib/supabase/client";

function AuthCallbackContent() {
  const searchParams = useSearchParams();
  const startedRef = useRef(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    const rawNext = searchParams.get("next") ?? "/dashboard";
    const nextPath =
      rawNext.startsWith("/") && !rawNext.startsWith("//")
        ? rawNext
        : "/dashboard";

    const code = searchParams.get("code");
    const oauthError =
      searchParams.get("error_description") || searchParams.get("error");

    async function completeAuth() {
      if (oauthError) {
        setErrorMessage(oauthError);
        return;
      }

      try {
        const supabase = createClient();

        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (!error) {
            window.location.replace(nextPath);
            return;
          }

          // En caso de reintento/doble carga, verifica si la sesión ya se guardó
          const {
            data: { session },
          } = await supabase.auth.getSession();
          if (session) {
            window.location.replace(nextPath);
            return;
          }

          setErrorMessage(
            error.message || "No se pudo completar el inicio de sesión.",
          );
          return;
        }

        // Flujo implícito (#access_token) o sesión ya activa
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (session) {
          window.location.replace(nextPath);
          return;
        }

        window.location.replace("/login?error=auth_callback");
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Error inesperado al iniciar sesión.",
        );
      }
    }

    void completeAuth();
  }, [searchParams]);

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm rounded-2xl border border-slate-800 bg-[#121826] p-8 text-center shadow-2xl">
        <div className="mb-5 flex justify-center">
          <FinlyLogo size="lg" showText={false} />
        </div>

        {errorMessage ? (
          <div className="space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-500/15 text-rose-400">
              <AlertCircle className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-white">
                No se pudo completar el acceso
              </h1>
              <p className="mt-1.5 text-xs text-slate-400">{errorMessage}</p>
            </div>
            <Link
              href="/login"
              className="inline-flex w-full items-center justify-center rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
            >
              Volver a iniciar sesión
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            <Loader2 className="mx-auto h-7 w-7 animate-spin text-emerald-400" />
            <h1 className="text-base font-bold text-white">
              Iniciando sesión en Finly...
            </h1>
            <p className="text-xs text-slate-400">
              Validando tu cuenta de forma segura, un momento por favor.
            </p>
          </div>
        )}
      </div>
    </main>
  );
}

export default function AuthCallbackPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center px-4 py-10">
          <Loader2 className="h-7 w-7 animate-spin text-emerald-400" />
        </main>
      }
    >
      <AuthCallbackContent />
    </Suspense>
  );
}
