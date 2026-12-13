"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, LayoutDashboard } from "lucide-react";
import { FinlyLogo } from "@/components/brand/FinlyLogo";
import { ThemeToggleButton } from "@/components/ThemeProvider";
import { createClient } from "@/lib/supabase/client";

export function LegalHeader() {
  const router = useRouter();
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth
      .getSession()
      .then(({ data }) => {
        setIsAuthenticated(Boolean(data.session));
      })
      .catch(() => {});
  }, []);

  function handleBack() {
    if (typeof window !== "undefined") {
      const fromExternalSite =
        Boolean(document.referrer) &&
        !document.referrer.startsWith(window.location.origin);

      // If user navigated here inside Finly (including Next.js SPA links), return to exact previous page
      if (window.history.length > 1 && !fromExternalSite) {
        router.back();
        return;
      }
    }
    router.push(isAuthenticated ? "/dashboard" : "/");
  }

  const homeHref = isAuthenticated ? "/dashboard" : "/";

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#0b0f17]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-4 py-3.5 sm:px-6">
        <Link href={homeHref} className="shrink-0 transition hover:opacity-90">
          <FinlyLogo size="sm" />
        </Link>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <ThemeToggleButton compact />
          {isAuthenticated && (
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
            >
              <LayoutDashboard className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Ir al Resumen</span>
              <span className="sm:hidden">Resumen</span>
            </Link>
          )}
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-emerald-500/50 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Volver</span>
          </button>
        </div>
      </div>
    </header>
  );
}
