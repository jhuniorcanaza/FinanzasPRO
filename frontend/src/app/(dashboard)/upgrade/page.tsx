"use client";

import { Check, Crown, MessageCircle, Smartphone, Sparkles } from "lucide-react";
import { useUserProfile } from "@/components/UserProfileContext";

const ALL_UNLOCKED_FEATURES = [
  "Cuentas bancarias, efectivo y billeteras QR ilimitadas",
  "Traspasos internos y cambio de divisas (Bs ↔ USD)",
  "Categorías personalizadas con gráficos por banco y categoría",
  "Módulo completo de Inventario y Ventas con fotos en la nube",
  "Objetivos de ahorro, gastos fijos y semáforo de límite diario",
  "Deudas (Me deben / Debo), recordatorios y exportación a Excel",
  "Asistente Finly IA por voz y texto para registrar gastos y calcular ganancias",
];

export default function UpgradePage() {
  const { profile, loading } = useUserProfile();
  const isPro = profile?.plan === "PRO";
  const whatsappPhone = (
    process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || "59157783514"
  ).replace(/\D/g, "");

  const whatsappText = profile?.email
    ? `Hola, uso Finly (${profile.email}) y quiero consultar sobre soporte o el Plan PRO.`
    : "Hola, uso Finly y quiero consultar sobre soporte o el Plan PRO.";
  const whatsappMessage = encodeURIComponent(whatsappText);
  const whatsappUrl = whatsappPhone
    ? `https://wa.me/${whatsappPhone}?text=${whatsappMessage}`
    : `https://wa.me/?text=${whatsappMessage}`;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="rounded-3xl border border-emerald-500/35 bg-gradient-to-br from-emerald-500/15 via-[#121826] to-sky-500/10 p-6 sm:p-8">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
          <Sparkles className="h-3.5 w-3.5" />
          Lanzamiento Abierto
        </span>

        <h1 className="mt-3 text-2xl font-extrabold text-white sm:text-3xl">
          ¡Todas las herramientas están desbloqueadas gratis por lanzamiento!
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-300">
          Disfruta de todos los módulos sin restricciones mientras crecemos la
          comunidad. Tu plan actual:{" "}
          {loading && !profile ? (
            <span className="inline-block h-4 w-36 animate-pulse rounded bg-slate-700/70 align-middle" />
          ) : (
            <span className="font-bold text-amber-300">
              {isPro ? "PRO (Pionero)" : "FREE (Acceso Total Lanzamiento)"}
            </span>
          )}
          .
        </p>

        <ul className="mt-5 grid gap-2.5 text-sm text-slate-200 sm:grid-cols-2">
          {ALL_UNLOCKED_FEATURES.map((f) => (
            <li key={f} className="flex items-start gap-2">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <span>{f}</span>
            </li>
          ))}
        </ul>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          {loading && !profile ? (
            <span className="inline-flex h-10 w-60 animate-pulse rounded-xl bg-slate-800/80" />
          ) : (
            <>
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-emerald-400"
              >
                <MessageCircle className="h-4 w-4" />
                Contactar soporte por WhatsApp
              </a>
              {!isPro && (
                <span className="inline-flex items-center gap-1.5 text-xs text-amber-300">
                  <Crown className="h-4 w-4" />
                  Los primeros usuarios tendrán descuento vitalicio en Plan PRO
                </span>
              )}
            </>
          )}
        </div>
      </div>

      {/* PWA Install guide */}
      <section className="rounded-2xl border border-slate-800 bg-[#121826] p-6">
        <div className="flex items-center gap-2.5">
          <Smartphone className="h-5 w-5 text-emerald-400" />
          <h2 className="text-base font-bold text-white">
            Instala Finly como App en tu celular (PWA)
          </h2>
        </div>
        <div className="mt-3 grid gap-4 text-xs text-slate-300 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <p className="font-semibold text-white">En Android (Chrome):</p>
            <p className="mt-1 text-slate-400">
              Abre esta página en Chrome → toca los <strong>3 puntos (⋮)</strong>{" "}
              arriba a la derecha → selecciona{" "}
              <strong>&ldquo;Instalar aplicación&rdquo;</strong> o{" "}
              <strong>&ldquo;Agregar a la pantalla principal&rdquo;</strong>.
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <p className="font-semibold text-white">En iPhone (Safari):</p>
            <p className="mt-1 text-slate-400">
              Abre esta página en Safari → toca el botón{" "}
              <strong>Compartir (↑)</strong> → selecciona{" "}
              <strong>&ldquo;Agregar a inicio&rdquo;</strong>.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
