"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { Eye, EyeOff, Lock, Mail, User } from "lucide-react";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { FinlyLogo } from "@/components/brand/FinlyLogo";
import { ThemeToggleButton } from "@/components/ThemeProvider";
import { translateAuthError } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";

export default function RegisterPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);

    if (fullName.trim().length < 2) {
      setError("Ingresa tu nombre completo (mínimo 2 caracteres).");
      return;
    }

    if (password.length < 6) {
      setError("La contraseña debe tener al menos 6 caracteres.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Las contraseñas no coinciden.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { full_name: fullName.trim() },
          emailRedirectTo: `${window.location.origin}/auth/callback?next=/onboarding`,
        },
      });
      if (signUpError) {
        setError(translateAuthError(signUpError.message));
        return;
      }
      if (data.session) {
        router.push("/onboarding");
        router.refresh();
      } else {
        setMessage(
          "¡Cuenta creada! Revisa tu correo electrónico para confirmar tu cuenta y entrar a tu panel.",
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? translateAuthError(err.message)
          : "No se pudo crear la cuenta.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center px-4 py-10">
      <div className="fixed top-4 right-4 z-20">
        <ThemeToggleButton />
      </div>
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#121826] p-8 shadow-2xl shadow-black/40">
        <Link href="/" className="mb-6 flex items-center gap-3 transition hover:opacity-90">
          <FinlyLogo size="lg" showText={false} />
          <div>
            <p className="text-lg font-extrabold tracking-tight text-white">
              Fin<span className="finly-wordmark-accent">ly</span>
            </p>
            <p className="text-xs text-slate-400">
              Acceso completo gratis por lanzamiento
            </p>
          </div>
        </Link>

        <h1 className="text-2xl font-bold text-white">Crear cuenta gratis</h1>
        <p className="mt-1 text-sm text-slate-400">
          Empieza en 20 segundos con tu cuenta de Google o con correo.
        </p>

        <div className="mt-6">
          <GoogleSignInButton
            label="Registrarme con Google"
            onError={(msg) => setError(msg)}
          />
        </div>

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-slate-800" />
          <span className="text-[11px] font-medium text-slate-500">
            o regístrate con correo
          </span>
          <div className="h-px flex-1 bg-slate-800" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Nombre completo
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Tu nombre completo"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2.5 pr-3.5 pl-10 text-sm text-white outline-none transition focus:border-emerald-500"
              />
            </div>
          </div>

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
                className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2.5 pr-3.5 pl-10 text-sm text-white outline-none transition focus:border-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Contraseña (mínimo 6 caracteres)
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type={showPassword ? "text" : "password"}
                required
                minLength={6}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2.5 pr-10 pl-10 text-sm text-white outline-none transition focus:border-emerald-500"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute top-1/2 right-3 -translate-y-1/2 text-slate-400 hover:text-white"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Confirmar contraseña
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type={showPassword ? "text" : "password"}
                required
                minLength={6}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2.5 pr-3.5 pl-10 text-sm text-white outline-none transition focus:border-emerald-500"
              />
            </div>
          </div>

          {error && (
            <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
              {error}
            </p>
          )}

          {message && (
            <p className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300">
              {message}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-emerald-500 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Creando tu cuenta..." : "Crear cuenta gratis"}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-slate-400">
          ¿Ya tienes cuenta?{" "}
          <Link
            href="/login"
            className="font-medium text-emerald-400 hover:underline"
          >
            Inicia sesión aquí
          </Link>
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t border-slate-800/80 pt-4 text-[11px] text-slate-500">
          <Link href="/privacidad" className="hover:text-emerald-400">
            Privacidad
          </Link>
          <span>·</span>
          <Link href="/terminos" className="hover:text-emerald-400">
            Términos
          </Link>
          <span>·</span>
          <span>
            Hecho por <strong className="text-slate-400">Jhunior Sonco</strong>
          </span>
        </div>
      </div>
    </main>
  );
}
