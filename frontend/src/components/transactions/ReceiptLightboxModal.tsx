"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Loader2,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  getReceiptSignedUrl,
  isPdfReceiptPath,
  parseReceiptPaths,
} from "@/lib/storage";

interface ReceiptLightboxModalProps {
  receiptPath: string | null;
  title?: string;
  subtitle?: string;
  onClose: () => void;
}

export function ReceiptLightboxModal({
  receiptPath,
  title = "Comprobante / Factura",
  subtitle,
  onClose,
}: ReceiptLightboxModalProps) {
  const paths = useMemo(() => parseReceiptPaths(receiptPath), [receiptPath]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setActiveIndex(0);
  }, [receiptPath]);

  const activePath = paths[activeIndex] ?? paths[0] ?? null;

  useEffect(() => {
    if (paths.length === 0) {
      setSignedUrls({});
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    Promise.all(
      paths.map(async (p) => {
        const url = await getReceiptSignedUrl(p);
        return [p, url] as const;
      }),
    )
      .then((entries) => {
        if (cancelled) return;
        const next: Record<string, string> = {};
        for (const [p, url] of entries) {
          if (url) next[p] = url;
        }
        if (Object.keys(next).length === 0) {
          setError("No se pudo cargar el comprobante privado.");
        } else {
          setSignedUrls(next);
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
  }, [paths]);

  useEffect(() => {
    if (!receiptPath) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [receiptPath, onClose]);

  if (!receiptPath || paths.length === 0) return null;

  const activeUrl = activePath ? signedUrls[activePath] ?? null : null;
  const activeIsPdf = isPdfReceiptPath(activePath);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-[#121826] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-bold text-white">{title}</h3>
            {subtitle && (
              <p className="truncate text-xs text-slate-400">{subtitle}</p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {activeUrl && (
              <>
                <a
                  href={activeUrl}
                  download
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/50 hover:text-white"
                  title="Descargar archivo"
                >
                  <Download className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="hidden sm:inline">Descargar</span>
                </a>
                <a
                  href={activeUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-500 hover:text-white"
                  title="Abrir en nueva pestaña"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  {activeIsPdf && (
                    <span className="hidden sm:inline">Abrir PDF</span>
                  )}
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

        {/* Multi-attachment switcher when user uploaded both QR image and PDF invoice */}
        {paths.length > 1 && (
          <div className="flex flex-wrap gap-1.5 border-b border-slate-800 bg-slate-950/60 px-4 py-2 sm:px-5">
            {paths.map((p, idx) => {
              const pdf = isPdfReceiptPath(p);
              const selected = idx === activeIndex;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                    selected
                      ? "border-emerald-500 bg-emerald-500 text-slate-950"
                      : "border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-600"
                  }`}
                >
                  {pdf ? (
                    <FileText className="h-3.5 w-3.5" />
                  ) : (
                    <ImageIcon className="h-3.5 w-3.5" />
                  )}
                  {pdf ? `Factura PDF #${idx + 1}` : `Imagen QR #${idx + 1}`}
                </button>
              );
            })}
          </div>
        )}

        <div className="flex flex-1 flex-col items-center justify-center overflow-auto bg-slate-950/90 p-4">
          {loading ? (
            <div className="flex flex-col items-center gap-2 py-16 text-xs text-slate-400">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
              <span>Descifrando enlace privado...</span>
            </div>
          ) : error ? (
            <p className="py-12 text-center text-sm text-rose-300">{error}</p>
          ) : activeUrl ? (
            activeIsPdf ? (
              <div className="flex w-full flex-col gap-3">
                <iframe
                  src={activeUrl}
                  title={title}
                  className="h-[64dvh] w-full rounded-xl border border-slate-800 bg-white shadow-lg"
                />
                <p className="text-center text-[11px] text-slate-400">
                  ¿En celular no se previsualiza el PDF?{" "}
                  <a
                    href={activeUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-emerald-400 hover:underline"
                  >
                    Toca aquí para abrir el PDF completo →
                  </a>
                </p>
              </div>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={activeUrl}
                alt={title}
                className="max-h-[70dvh] w-auto max-w-full rounded-xl object-contain shadow-lg"
              />
            )
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-slate-800 bg-slate-950/60 px-4 py-2.5 text-[11px] text-slate-400 sm:px-5">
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
