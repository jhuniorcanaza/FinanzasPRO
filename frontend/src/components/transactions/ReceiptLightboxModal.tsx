"use client";

import { useEffect, useState } from "react";
import { Download, ExternalLink, Loader2, ShieldCheck, X } from "lucide-react";
import { getReceiptSignedUrl } from "@/lib/storage";

interface ReceiptLightboxModalProps {
  receiptPath: string | null;
  title?: string;
  subtitle?: string;
  onClose: () => void;
}

export function ReceiptLightboxModal({
  receiptPath,
  title = "Comprobante / QR",
  subtitle,
  onClose,
}: ReceiptLightboxModalProps) {
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!receiptPath) {
      setSignedUrl(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    getReceiptSignedUrl(receiptPath)
      .then((url) => {
        if (cancelled) return;
        if (!url) {
          setError("No se pudo cargar el comprobante privado.");
        } else {
          setSignedUrl(url);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError("Error al obtener el enlace seguro del comprobante.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [receiptPath]);

  useEffect(() => {
    if (!receiptPath) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [receiptPath, onClose]);

  if (!receiptPath) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-[#121826] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-5 py-3.5">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-bold text-white">{title}</h3>
            {subtitle && (
              <p className="truncate text-xs text-slate-400">{subtitle}</p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {signedUrl && (
              <>
                <a
                  href={signedUrl}
                  download
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/50 hover:text-white"
                  title="Descargar comprobante"
                >
                  <Download className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="hidden sm:inline">Descargar</span>
                </a>
                <a
                  href={signedUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-slate-300 transition hover:border-slate-500 hover:text-white"
                  title="Abrir en nueva pestaña"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              aria-label="Cerrar comprobante"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center overflow-auto bg-slate-950/90 p-4">
          {loading ? (
            <div className="flex flex-col items-center gap-2 py-16 text-xs text-slate-400">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
              <span>Descifrando enlace privado...</span>
            </div>
          ) : error ? (
            <p className="py-12 text-center text-sm text-rose-300">{error}</p>
          ) : signedUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={signedUrl}
              alt={title}
              className="max-h-[70vh] w-auto max-w-full rounded-xl object-contain shadow-lg"
            />
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-slate-800 bg-slate-950/60 px-5 py-2.5 text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            Almacenamiento privado cifrado · solo visible con tu cuenta
          </span>
          <span className="hidden sm:inline">Esc para cerrar</span>
        </div>
      </div>
    </div>
  );
}
