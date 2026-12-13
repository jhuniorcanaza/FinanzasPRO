import Link from "next/link";
import {
  ArrowRight,
  Bell,
  Check,
  HandCoins,
  Landmark,
  Package,
  ShieldCheck,
  Smartphone,
  Target,
  TrendingUp,
  Wallet,
} from "lucide-react";

const FEATURES = [
  {
    icon: Landmark,
    title: "Cuentas, Bancos y Traspasos",
    desc: "Controla BCP, Banco Unión, efectivo, billeteras QR y traspasos internos sin distorsionar tus gastos.",
  },
  {
    icon: TrendingUp,
    title: "Ingresos, Egresos y Gráficos",
    desc: "Descubre al instante en qué categorías y en qué banco se va tu dinero, y exporta a Excel en 1 clic.",
  },
  {
    icon: Package,
    title: "Inventario y Ventas",
    desc: "Registra compras, sube fotos, suma pasajes o costos extra y calcula tu ganancia neta y ROI automático.",
  },
  {
    icon: Target,
    title: "Objetivos y Límite Diario",
    desc: "Define metas (ej. un celular o viaje) y recibe tu límite seguro de gasto diario con semáforo en vivo.",
  },
  {
    icon: Bell,
    title: "Recordatorios y Deudas",
    desc: "Avisos diarios para anotar tus gastos y control exacto de quién te debe o a quién le debes.",
  },
  {
    icon: Smartphone,
    title: "Instalable en tu Celular (PWA)",
    desc: "Úsala como app en Android o iPhone con botón rápido (+) y Modo Privacidad para ocultar saldos.",
  },
];

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#0b0f17] text-white">
      {/* Top Navbar */}
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Link href="/" className="flex items-center gap-2 text-lg font-bold">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
            <Wallet className="h-5 w-5" />
          </span>
          Finanzas<span className="text-emerald-400">Pro</span>
        </Link>

        <div className="flex items-center gap-3">
          <Link
            href="/login"
            className="rounded-lg px-3.5 py-2 text-sm font-medium text-slate-300 transition hover:text-white"
          >
            Iniciar sesión
          </Link>
          <Link
            href="/register"
            className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
          >
            Empezar gratis
          </Link>
        </div>
      </header>

      {/* Hero */}
      <main className="mx-auto max-w-6xl px-6 pt-12 pb-20">
        <section className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-1 text-xs font-semibold text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            Lanzamiento abierto · Todas las funciones gratis ahora
          </span>

          <h1 className="mt-5 text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl">
            Domina tu dinero, tus bancos y tu{" "}
            <span className="text-emerald-400">inventario</span> en un solo
            lugar.
          </h1>

          <p className="mx-auto mt-5 max-w-2xl text-base text-slate-400 sm:text-lg">
            Separa tu capital de negocio de tus gastos personales, descubre en
            qué se te va cada peso y calcula tu límite de gasto diario para
            cumplir tus metas sin pasarte.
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
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-6 py-3.5 text-sm font-semibold text-white transition hover:border-slate-500"
            >
              Ya tengo cuenta
            </Link>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              Sin tarjeta de crédito
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              Bolivianos (Bs) y Dólares (USD)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              Datos 100% privados en la nube
            </span>
          </div>
        </section>

        {/* Feature Grid */}
        <section className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="rounded-2xl border border-slate-800 bg-[#121826] p-6 transition hover:border-slate-700"
              >
                <div className="mb-3.5 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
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
        <section className="mt-16 flex flex-col items-center justify-between gap-6 rounded-3xl border border-emerald-500/30 bg-gradient-to-r from-emerald-500/10 via-[#121826] to-sky-500/10 p-8 sm:flex-row">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
              <HandCoins className="h-4 w-4" />
              Emprende y ahorra con claridad
            </p>
            <h2 className="mt-1 text-2xl font-bold text-white">
              Empieza hoy mismo y toma el control total de tu dinero.
            </h2>
          </div>
          <Link
            href="/register"
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-emerald-500 px-6 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-400"
          >
            Entrar gratis
            <ArrowRight className="h-4 w-4" />
          </Link>
        </section>
      </main>

      <footer className="border-t border-slate-800/80 py-6 text-center text-xs text-slate-500">
        © {new Date().getFullYear()} FinanzasPro · Control Financiero e
        Inventario
      </footer>
    </div>
  );
}
