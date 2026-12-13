"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { ArrowLeft, CheckCircle2, Mail } from "lucide-react";
import { FinlyLogo } from "@/components/brand/FinlyLogo";
import { translateAuthError } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const supabase = createClient();
      const redirectTo = `${window.location.origin}/auth/callback?next=/reset-password`;
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        { redirectTo },
      );
      if (resetError) {
        setError(translateAuthError(resetError.message));
        return;
      }
      setSent(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? translateAuthError(err.message)
          : "No se pudo enviar el enlace de recuperación.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#121826] p-8 shadow-2xl shadow-black/40">
        <Link href="/" className="mb-6 flex items-center gap-3 transition hover:opacity-90">
          <FinlyLogo size="lg" showText={false} />
          <div>
            <p className="text-lg font-bold tracking-tight text-white">
              Fin
              <span className="bg-gradient-to-r from-emerald-400 to-cyan-400 bg-clip-text text-transparent">
                ly
              </span>
            </p>
            <p className="text-xs text-slate-400">Recuperación de acceso</p>
          </div>
        </Link>

        <h1 className="text-2xl font-bold text-white">
          ¿Olvidaste tu contraseña?
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Ingresa tu correo registrado y te enviaremos un enlace seguro para
          crear una nueva contraseña.
        </p>

        {sent ? (
          <div className="mt-6 space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm text-emerald-300">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <p className="font-semibold">¡Enlace enviado!</p>
                <p className="mt-1 text-xs text-emerald-200/90">
                  Revisa tu bandeja de entrada (y carpeta de Spam) en{" "}
                  <strong>{email}</strong> y haz clic en el enlace para
                  restablecer tu contraseña.
                </p>
              </div>
            </div>
            <Link
              href="/login"
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
            >
              <ArrowLeft className="h-4 w-4" />
              Volver a iniciar sesión
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Correo electrónico
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tu@correo.com"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2.5 pr-3.5 pl-10 text-sm text-white outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            {error && (
              <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-emerald-500 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
            >
              {loading ? "Enviando enlace..." : "Enviar enlace de recuperación"}
            </button>

            <div className="pt-1 text-center">
              <Link
                href="/login"
                className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Volver al inicio de sesión
              </Link>
            </div>
          </form>
        )}
      </div>
    </main>
  );
}
