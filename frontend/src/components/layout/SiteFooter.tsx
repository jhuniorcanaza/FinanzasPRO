import Link from "next/link";
import { Code2, MessageCircle, ShieldCheck, FileText } from "lucide-react";
import { FinlyLogo } from "@/components/brand/FinlyLogo";

export function SiteFooter() {
  const whatsappPhone = (
    process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || "59157783514"
  ).replace(/\D/g, "");
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-slate-800/80 bg-[#0f1522]/60">
      <div className="mx-auto max-w-6xl px-5 py-8 sm:px-6">
        <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
          <div className="space-y-1.5">
            <Link href="/" className="inline-flex transition hover:opacity-90">
              <FinlyLogo size="sm" />
            </Link>
            <p className="text-xs text-slate-400">
              Control inteligente de finanzas personales, bancos, inventario y metas.
            </p>
          </div>

          <nav
            aria-label="Enlaces legales y soporte"
            className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-slate-400"
          >
            <Link
              href="/privacidad"
              className="inline-flex items-center gap-1.5 transition hover:text-emerald-400"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Política de Privacidad
            </Link>
            <Link
              href="/terminos"
              className="inline-flex items-center gap-1.5 transition hover:text-emerald-400"
            >
              <FileText className="h-3.5 w-3.5" />
              Condiciones del Servicio
            </Link>
            <a
              href={`https://wa.me/${whatsappPhone}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 transition hover:text-emerald-400"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              Soporte
            </a>
          </nav>
        </div>

        <div className="mt-6 flex flex-col items-start justify-between gap-3 border-t border-slate-800/80 pt-5 text-xs text-slate-500 sm:flex-row sm:items-center">
          <p>© {year} Finly · Todos los derechos reservados.</p>

          <p className="inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-950/60 px-3 py-1 text-[11px] font-medium text-slate-400">
            <Code2 className="h-3.5 w-3.5 text-emerald-400" />
            <span>Crafted &amp; desarrollado por</span>
            <span className="finly-wordmark-accent font-bold">
              Jhunior Sonco
            </span>
          </p>
        </div>
      </div>
    </footer>
  );
}
