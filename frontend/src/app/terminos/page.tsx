import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, FileText } from "lucide-react";
import { FinlyLogo } from "@/components/brand/FinlyLogo";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { ThemeToggleButton } from "@/components/ThemeProvider";

export const metadata: Metadata = {
  title: "Condiciones del Servicio — Finly",
  description:
    "Términos y condiciones de uso de la plataforma Finly de finanzas personales e inventario.",
};

export default function TermsOfServicePage() {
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
          <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/35 bg-sky-500/10 px-3 py-1 text-xs font-semibold text-sky-300">
            <FileText className="h-3.5 w-3.5" />
            Términos de Uso
          </span>

          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-white">
            Condiciones del Servicio de Finly
          </h1>
          <p className="mt-2 text-xs text-slate-400">
            Última actualización: diciembre de 2026 · Plataforma:{" "}
            <span className="font-semibold text-slate-300">
              finly.lynnks.com.bo
            </span>
          </p>

          <div className="mt-8 space-y-6 text-sm leading-relaxed text-slate-300">
            <section className="space-y-2">
              <h2 className="text-base font-bold text-white">
                1. Aceptación de los términos
              </h2>
              <p>
                Al crear una cuenta o utilizar <strong>Finly</strong>, aceptas
                estas Condiciones del Servicio y nuestra{" "}
                <Link
                  href="/privacidad"
                  className="font-semibold text-emerald-400 hover:underline"
                >
                  Política de Privacidad
                </Link>
                .
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-white">
                2. Naturaleza de la plataforma
              </h2>
              <p>
                <strong>Finly</strong> es una herramienta digital de registro,
                organización y cálculo personal para tus finanzas e inventario.
                Finly <strong>no es una entidad financiera ni bancaria</strong>,
                no custodia dinero real y no ofrece asesoría contable, fiscal ni
                de inversión regulada. Todas las decisiones económicas son
                responsabilidad exclusiva del usuario.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-white">
                3. Uso adecuado y Finly IA
              </h2>
              <ul className="list-disc space-y-1 pl-5 text-slate-400">
                <li>
                  Eres responsable de mantener la confidencialidad de tu cuenta
                  y de verificar los montos antes de confirmar cualquier
                  registro sugerido por <strong>Finly IA</strong>.
                </li>
                <li>
                  El asistente Finly IA está sujeto a cuotas diarias razonables
                  para prevenir abusos y está diseñado exclusivamente para
                  consultas de finanzas personales e inventario.
                </li>
                <li>
                  Nos reservamos el derecho de suspender cuentas que realicen
                  uso abusivo, automatizado o malintencionado de la plataforma.
                </li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-white">
                4. Planes y disponibilidad
              </h2>
              <p>
                Durante la etapa de lanzamiento abierto, las funcionalidades de
                Finly se ofrecen de forma gratuita. Si en el futuro se incorporan
                planes opcionales de pago (Plan PRO), los precios y beneficios se
                informarán de manera clara y anticipada sin cargos automáticos
                ocultos.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-white">
                5. Propiedad intelectual y contacto
              </h2>
              <p>
                La marca <strong>Finly</strong>, su diseño, interfaz y código
                son propiedad intelectual desarrollada por{" "}
                <strong>Jhunior Sonco</strong>. Para soporte, sugerencias o
                consultas legales puedes escribir a{" "}
                <a
                  href="mailto:jhunior341@gmail.com"
                  className="font-semibold text-emerald-400 hover:underline"
                >
                  jhunior341@gmail.com
                </a>
                .
              </p>
            </section>
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
