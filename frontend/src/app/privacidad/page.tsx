import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Lock, ShieldCheck } from "lucide-react";
import { FinlyLogo } from "@/components/brand/FinlyLogo";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { ThemeToggleButton } from "@/components/ThemeProvider";

export const metadata: Metadata = {
  title: "Política de Privacidad — Finly",
  description:
    "Conoce cómo Finly protege tus datos financieros, tu acceso con Google y tu privacidad.",
};

export default function PrivacyPolicyPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#0b0f17] text-white">
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#0b0f17]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-5 py-3.5 sm:px-6">
          <Link href="/" className="transition hover:opacity-90">
            <FinlyLogo size="sm" />
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggleButton />
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Volver
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-10 sm:px-6 sm:py-14">
        <div className="rounded-3xl border border-slate-800 bg-[#121826] p-6 sm:p-10">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            Privacidad y Protección de Datos
          </span>

          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-white">
            Política de Privacidad de Finly
          </h1>
          <p className="mt-2 text-xs text-slate-400">
            Última actualización: diciembre de 2026 · Sitio oficial:{" "}
            <span className="font-semibold text-slate-300">
              finly.lynnks.com.bo
            </span>
          </p>

          <div className="mt-8 space-y-6 text-sm leading-relaxed text-slate-300">
            <section className="space-y-2">
              <h2 className="text-base font-bold text-white">
                1. Información que recopilamos
              </h2>
              <p>
                En <strong>Finly</strong> solo recopilamos la información
                estrictamente necesaria para ofrecerte el servicio de gestión de
                finanzas personales e inventario:
              </p>
              <ul className="list-disc space-y-1 pl-5 text-slate-400">
                <li>
                  <strong>Datos de cuenta:</strong> correo electrónico, nombre
                  visible o apodo, zona horaria, moneda preferida y foto/avatar
                  de perfil opcional.
                </li>
                <li>
                  <strong>Registros financieros introducidos por ti:</strong>{" "}
                  cuentas, saldos, ingresos, egresos, traspasos, deudas,
                  productos de inventario, fotos de productos, objetivos y
                  recordatorios. Finly <strong>nunca</strong> te solicita
                  contraseñas bancarias ni números de tarjeta.
                </li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-white">
                2. Inicio de sesión con Google (Google OAuth)
              </h2>
              <p>
                Cuando eliges <em>&ldquo;Continuar con Google&rdquo;</em>, Finly
                solicita únicamente los permisos básicos de identidad (
                <code>email</code> y <code>profile</code>) para crear o abrir tu
                sesión y mostrar tu nombre y foto de perfil.{" "}
                <strong>
                  No accedemos a tus correos de Gmail, archivos de Google Drive,
                  contactos ni calendario.
                </strong>
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-white">
                3. Uso de Finly IA (Voz y Texto)
              </h2>
              <p>
                Cuando utilizas el asistente <strong>Finly IA</strong>, el
                mensaje de texto o la nota de voz que envías se procesa de forma
                puntual únicamente para transcribir tu registro o responder tu
                consulta financiera con tus propios datos. No almacenamos los
                archivos de audio de tus notas de voz en el servidor.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-white">
                4. Seguridad y privacidad estricta
              </h2>
              <div className="flex items-start gap-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-4 text-xs text-emerald-200">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <p>
                  Toda la comunicación viaja cifrada mediante HTTPS/TLS y cada
                  tabla de nuestra base de datos cuenta con aislamiento{" "}
                  <strong>Row Level Security (RLS)</strong> por usuario. Tus
                  saldos, gastos y movimientos son privados y nunca se venden ni
                  se comparten con terceros con fines publicitarios.
                </p>
              </div>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-white">
                5. Tus derechos y eliminación de cuenta
              </h2>
              <p>
                Puedes exportar tus movimientos e inventario en formato Excel
                (CSV) en cualquier momento, editar o eliminar tus registros
                directamente desde la plataforma, o solicitar la eliminación
                completa y permanente de tu cuenta escribiendo a{" "}
                <a
                  href="mailto:jhunior341@gmail.com"
                  className="font-semibold text-emerald-400 hover:underline"
                >
                  jhunior341@gmail.com
                </a>{" "}
                o por WhatsApp de soporte.
              </p>
            </section>
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
