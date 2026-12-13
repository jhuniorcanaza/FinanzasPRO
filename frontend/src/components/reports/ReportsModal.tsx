"use client";

import { useState } from "react";
import {
  FileSpreadsheet,
  FileText,
  Loader2,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import {
  exportExecutivePdfReport,
  exportFullExcelReport,
} from "@/lib/reports";
import type {
  AccountsResponse,
  Currency,
  DebtsResponse,
  GoalsOverviewResponse,
  ResaleResponse,
  TransactionsAnalyticsResponse,
  TransactionsResponse,
  UserProfile,
} from "@/types/finance";

interface ReportsModalProps {
  open: boolean;
  profile: UserProfile | null;
  hasUsdAccounts?: boolean;
  onClose: () => void;
  onExported: (message: string) => void;
}

type ReportPeriod = "today" | "week" | "month" | "all";

const PERIOD_OPTIONS: Array<{ value: ReportPeriod; label: string }> = [
  { value: "today", label: "Hoy" },
  { value: "week", label: "Esta semana" },
  { value: "month", label: "Este mes" },
  { value: "all", label: "Todo el historial" },
];

export function ReportsModal({
  open,
  profile,
  hasUsdAccounts = false,
  onClose,
  onExported,
}: ReportsModalProps) {
  const [period, setPeriod] = useState<ReportPeriod>("month");
  const [currency, setCurrency] = useState<Currency>(
    profile?.defaultCurrency || "BOB",
  );
  const [includeAccounts, setIncludeAccounts] = useState(true);
  const [includeTransactions, setIncludeTransactions] = useState(true);
  const [includeInventory, setIncludeInventory] = useState(
    profile?.resaleModuleEnabled !== false,
  );
  const [includeGoals, setIncludeGoals] = useState(true);
  const [includeDebts, setIncludeDebts] = useState(true);

  const [busyFormat, setBusyFormat] = useState<"pdf" | "xlsx" | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function runExport(format: "pdf" | "xlsx") {
    setBusyFormat(format);
    setError(null);
    try {
      const [accs, txs, analytics, resale, goals, debts] = await Promise.all([
        apiFetch<AccountsResponse>("/accounts"),
        includeTransactions
          ? apiFetch<TransactionsResponse>(
              `/transactions?period=${period}&limit=500`,
            )
          : Promise.resolve({ items: [], summary: { income: 0, expense: 0, net: 0, count: 0 } }),
        apiFetch<TransactionsAnalyticsResponse>(
          `/transactions/analytics?period=${period}&currency=${currency}&scope=PERSONAL`,
        ),
        includeInventory
          ? apiFetch<ResaleResponse>(`/resale?status=ALL&currency=${currency}`)
          : Promise.resolve(null),
        includeGoals
          ? apiFetch<GoalsOverviewResponse>(`/goals?currency=${currency}`)
          : Promise.resolve(null),
        includeDebts
          ? apiFetch<DebtsResponse>(`/debts?status=ALL&currency=${currency}`)
          : Promise.resolve(null),
      ]);

      const periodLabel =
        PERIOD_OPTIONS.find((p) => p.value === period)?.label || "Este mes";
      const userName =
        profile?.nickname ||
        profile?.fullName ||
        profile?.email?.split("@")[0] ||
        "Usuario";

      const payload = {
        userName,
        userEmail: profile?.email || "",
        periodLabel,
        periodSlug: period,
        currency,
        generatedAt: new Date(),
        accounts: accs.accounts,
        transactions: txs.items,
        analytics,
        resaleItems: resale?.items ?? [],
        resaleSummary: resale?.summary ?? null,
        goals: goals?.goals ?? [],
        debts: debts?.items ?? [],
        sections: {
          accounts: includeAccounts,
          transactions: includeTransactions,
          inventory: includeInventory,
          goals: includeGoals,
          debts: includeDebts,
        },
      };

      if (format === "pdf") {
        await exportExecutivePdfReport(payload);
        onExported("Reporte ejecutivo PDF descargado correctamente.");
      } else {
        await exportFullExcelReport(payload);
        onExported("Libro Excel (.xlsx) multi-hoja descargado correctamente.");
      }
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo generar el reporte. Intenta nuevamente.",
      );
    } finally {
      setBusyFormat(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-xs sm:p-4">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-800 bg-[#121826] p-5 shadow-2xl sm:p-6">
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-white">
              Centro de Reportes
            </h2>
            <p className="text-xs text-slate-400">
              Descarga tu estado financiero en PDF ejecutivo o libro Excel real
              (.xlsx) con varias hojas.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Cerrar reportes"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5">
          {/* Period picker */}
          <div>
            <label className="mb-2 block text-xs font-semibold text-slate-300">
              Período de movimientos y gráficos
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {PERIOD_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setPeriod(opt.value)}
                  className={`rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                    period === opt.value
                      ? "border-emerald-500 bg-emerald-500 text-slate-950"
                      : "border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-600"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Currency picker if USD exists */}
          {hasUsdAccounts && (
            <div>
              <label className="mb-2 block text-xs font-semibold text-slate-300">
                Moneda principal del reporte
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(["BOB", "USD"] as Currency[]).map((cur) => (
                  <button
                    key={cur}
                    type="button"
                    onClick={() => setCurrency(cur)}
                    className={`rounded-xl border py-2 text-xs font-semibold transition ${
                      currency === cur
                        ? "border-sky-500 bg-sky-500/15 text-sky-300"
                        : "border-slate-800 bg-slate-950/60 text-slate-400 hover:text-white"
                    }`}
                  >
                    {cur === "BOB" ? "Bolivianos (Bs)" : "Dólares (USD)"}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Sections checklist */}
          <div>
            <label className="mb-2 block text-xs font-semibold text-slate-300">
              Secciones a incluir
            </label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {[
                {
                  label: "Cuentas y Bancos",
                  checked: includeAccounts,
                  toggle: setIncludeAccounts,
                },
                {
                  label: "Movimientos y Categorías",
                  checked: includeTransactions,
                  toggle: setIncludeTransactions,
                },
                {
                  label: "Inventario, Lotes y Ventas",
                  checked: includeInventory,
                  toggle: setIncludeInventory,
                },
                {
                  label: "Objetivos de Ahorro",
                  checked: includeGoals,
                  toggle: setIncludeGoals,
                },
                {
                  label: "Deudas (Me deben / Debo)",
                  checked: includeDebts,
                  toggle: setIncludeDebts,
                },
              ].map((item) => (
                <label
                  key={item.label}
                  className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs text-slate-200 transition hover:border-slate-700"
                >
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={(e) => item.toggle(e.target.checked)}
                    className="h-4 w-4 accent-emerald-500"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
          </div>

          {error && (
            <p className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-300">
              {error}
            </p>
          )}

          {/* Download format cards */}
          <div className="grid gap-3 pt-1 sm:grid-cols-2">
            <button
              type="button"
              disabled={busyFormat !== null}
              onClick={() => runExport("pdf")}
              className="flex flex-col items-start gap-2 rounded-2xl border border-rose-500/35 bg-rose-500/10 p-4 text-left transition hover:border-rose-500 hover:bg-rose-500/15 disabled:opacity-50"
            >
              <div className="flex w-full items-center justify-between">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500 text-white">
                  {busyFormat === "pdf" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <FileText className="h-4 w-4" />
                  )}
                </span>
                <span className="rounded-md bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-400">
                  A4 PDF
                </span>
              </div>
              <div>
                <p className="text-sm font-bold text-white">
                  {busyFormat === "pdf"
                    ? "Generando PDF..."
                    : "Descargar PDF Ejecutivo"}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Formato visual listo para imprimir o compartir por WhatsApp.
                </p>
              </div>
            </button>

            <button
              type="button"
              disabled={busyFormat !== null}
              onClick={() => runExport("xlsx")}
              className="flex flex-col items-start gap-2 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 text-left transition hover:border-emerald-500 hover:bg-emerald-500/15 disabled:opacity-50"
            >
              <div className="flex w-full items-center justify-between">
                <span className="preserve-white flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 text-white">
                  {busyFormat === "xlsx" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="h-4 w-4" />
                  )}
                </span>
                <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                  .XLSX
                </span>
              </div>
              <div>
                <p className="text-sm font-bold text-white">
                  {busyFormat === "xlsx"
                    ? "Generando Excel..."
                    : "Descargar Excel Real"}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Libro multi-hoja con columnas separadas y montos listos para
                  sumar.
                </p>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
