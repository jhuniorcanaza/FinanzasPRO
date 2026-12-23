import Link from "next/link";
import {
  ArrowRight,
  Bell,
  Check,
  HandCoins,
  Landmark,
  Mic,
  Package,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";
import { FinlyLogo } from "@/components/brand/FinlyLogo";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { ThemeToggleButton } from "@/components/ThemeProvider";

const FEATURES = [
  {
    icon: Landmark,
    accent: "bg-emerald-500/15 text-emerald-400",
    title: "Cuentas, Bancos y Traspasos",
    desc: "Controla BCP, Banco Unión, efectivo, billeteras QR y traspasos internos sin distorsionar tus gastos personales.",
  },
  {
    icon: Sparkles,
    accent: "bg-cyan-500/15 text-sky-400",
    title: "Finly IA por Voz y Texto",
    desc: "Dicta tus gastos como nota de voz, consulta tus deudas o simula ganancias y ROI de tu inventario al instante.",
  },
  {
    icon: Package,
    accent: "bg-amber-500/15 text-amber-400",
    title: "Inventario por Lotes y Ventas",
    desc: "Compra por unidad o lote, suma pasajes o envíos, vende por partes a distintos precios y mide tu ganancia neta.",
  },
  {
    icon: Target,
    accent: "bg-violet-500/15 text-violet-400",
    title: "Objetivos y Límite Diario",
    desc: "Define metas de ahorro y recibe tu límite seguro de gasto diario con semáforo en vivo y consejos reales.",
  },
  {
    icon: TrendingUp,
    accent: "bg-rose-500/15 text-rose-400",
    title: "Gráficos y Reportes PDF / Excel",
    desc: "Descubre exactamente en qué categorías y en qué banco se va tu dinero y descarga reportes completos en 1 clic.",
  },
  {
    icon: Smartphone,
    accent: "bg-sky-500/15 text-sky-400",
    title: "App Instalable (PWA) + Deudas",
    desc: "Instálala en Android o iPhone con recordatorios, control de quién te debe y Modo Privacidad para tus saldos.",
  },
];

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#0b0f17] text-white">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#0b0f17]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3 sm:px-6 sm:py-3.5">
          <Link href="/" className="shrink-0 transition hover:opacity-90">
            <FinlyLogo size="sm" />
          </Link>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            <ThemeToggleButton compact />
            <Link
              href="/login"
              className="rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-300 transition hover:bg-slate-800 hover:text-white sm:px-3.5 sm:text-sm"
            >
              <span className="sm:hidden">Entrar</span>
              <span className="hidden sm:inline">Iniciar sesión</span>
            </Link>
            <Link
              href="/register"
              className="rounded-xl bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950 shadow-sm transition hover:bg-emerald-400 sm:px-4 sm:text-sm"
            >
              <span className="sm:hidden">Crear cuenta</span>
              <span className="hidden sm:inline">Empezar gratis</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <main className="mx-auto max-w-6xl px-5 pt-12 pb-20 sm:px-6 sm:pt-16">
        <section className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-1.5 text-xs font-semibold text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            Lanzamiento abierto · Todas las funciones gratis ahora
          </span>

          <h1 className="mt-6 text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl lg:leading-[1.08]">
            Controla tu dinero, tus bancos y tu{" "}
            <span className="finly-wordmark-accent">inventario</span> con
            claridad total.
          </h1>

          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-slate-400 sm:text-lg">
            Separa tu capital de negocio de tus gastos personales, dicta tus
            gastos con <strong>Finly IA</strong>, vende lotes por partes y
            conoce tu límite de gasto diario para cumplir tus metas sin pasarte.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/register"
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-6 py-3.5 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400"
            >
              Crear cuenta gratis en 20s
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-[#121826] px-6 py-3.5 text-sm font-semibold text-white transition hover:border-slate-500"
            >
              Ya tengo cuenta
            </Link>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs font-medium text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              Acceso en 1 clic con Google
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              Bolivianos (Bs) y Dólares (USD)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              Modo Claro y Oscuro · App PWA
            </span>
          </div>
        </section>

        {/* Visual Product Bento Preview */}
        <section className="mx-auto mt-12 max-w-4xl rounded-3xl border border-slate-800 bg-[#121826] p-4 sm:p-6">
          <div className="grid gap-3.5 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Balance Personal</span>
                <Landmark className="h-4 w-4 text-emerald-400" />
              </div>
              <p className="mt-2 text-2xl font-extrabold text-white tabular-nums">
                4.850,00 Bs
              </p>
              <p className="mt-1 text-[11px] font-medium text-emerald-400">
                BCP · Banco Unión · Efectivo · Yape
              </p>
            </div>

            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
              <div className="flex items-center justify-between text-xs font-medium text-emerald-300">
                <span>Límite seguro hoy</span>
                <Target className="h-4 w-4 text-emerald-400" />
              </div>
              <p className="mt-2 text-2xl font-extrabold text-emerald-400 tabular-nums">
                68,50 Bs
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                Meta activa: Celular nuevo · Al día ✓
              </p>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Ganancia Inventario</span>
                <TrendingUp className="h-4 w-4 text-sky-400" />
              </div>
              <p className="mt-2 text-2xl font-extrabold text-sky-400 tabular-nums">
                +1.240,00 Bs
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                Lotes parciales · ROI promedio 38,4%
              </p>
            </div>
          </div>

          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-950/60 px-4 py-3">
            <div className="flex items-center gap-3">
              <span className="preserve-white flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-cyan-500 text-white">
                <Mic className="h-4 w-4" />
              </span>
              <div className="text-left">
                <p className="text-xs font-bold text-white">
                  “Hoy gasté 4 Bs en pasaje al ir a recoger a mi pareja”
                </p>
                <p className="text-[11px] text-slate-400">
                  Finly IA detectó: Gasto · 4,00 Bs · Pasajes · Efectivo → Confirmar en 1 clic
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-400">
              <Bell className="h-3 w-3" />
              Voz y Texto
            </span>
          </div>
        </section>

        {/* Feature Grid */}
        <section className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="group rounded-2xl border border-slate-800 bg-[#121826] p-6 transition hover:-translate-y-0.5 hover:border-slate-700"
              >
                <div
                  className={`mb-4 flex h-11 w-11 items-center justify-center rounded-xl ${item.accent}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <h2 className="text-base font-bold text-white">{item.title}</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-400">
                  {item.desc}
                </p>
              </div>
            );
          })}
        </section>

        {/* Bottom CTA */}
        <section className="mt-14 flex flex-col items-center justify-between gap-6 rounded-3xl border border-emerald-500/30 bg-gradient-to-r from-emerald-500/10 via-[#121826] to-sky-500/10 p-8 sm:flex-row">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-400">
              <HandCoins className="h-4 w-4" />
              Emprende y ahorra con claridad
            </p>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-white">
              Empieza hoy mismo y toma el control total de tu dinero.
            </h2>
          </div>
          <Link
            href="/register"
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-emerald-500 px-6 py-3.5 text-sm font-bold text-slate-950 shadow-md transition hover:bg-emerald-400"
          >
            Entrar gratis
            <ArrowRight className="h-4 w-4" />
          </Link>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
