"use client";

import { useState } from "react";
import {
  CalendarRange,
  FileSpreadsheet,
  FileText,
  Loader2,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import {
  formatCustomRangeLabel,
  getDefaultCustomRange,
  getPresetRange,
  toEndOfDayIso,
  toStartOfDayIso,
} from "@/lib/dateRange";
import {
  exportExecutivePdfReport,
  exportFullExcelReport,
} from "@/lib/reports";
import type {
  AccountsResponse,
  Currency,
  DebtsResponse,
  GoalsOverviewResponse,
  PeriodFilter,
  RemindersResponse,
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

const PERIOD_OPTIONS: Array<{ value: PeriodFilter; label: string }> = [
  { value: "today", label: "Hoy" },
  { value: "week", label: "Semana" },
  { value: "month", label: "Este mes" },
  { value: "all", label: "Todo" },
  { value: "custom", label: "Desde – Hasta" },
];

export function ReportsModal({
  open,
  profile,
  hasUsdAccounts = false,
  onClose,
  onExported,
}: ReportsModalProps) {
  const defaultRange = getDefaultCustomRange();
  const [period, setPeriod] = useState<PeriodFilter>("month");
  const [customStart, setCustomStart] = useState(defaultRange.start);
  const [customEnd, setCustomEnd] = useState(defaultRange.end);
  const [currency, setCurrency] = useState<Currency>(
    profile?.defaultCurrency || "BOB",
  );
  const [includeAccounts, setIncludeAccounts] = useState(true);
  const [includeTransactions, setIncludeTransactions] = useState(true);
  const [includeInventory, setIncludeInventory] = useState(
    profile?.resaleModuleEnabled !== false,
  );
  const [includeGoals, setIncludeGoals] = useState(true);
  const [includeBills, setIncludeBills] = useState(true);
  const [includeDebts, setIncludeDebts] = useState(true);
  const [includeReminders, setIncludeReminders] = useState(true);

  const [busyFormat, setBusyFormat] = useState<"pdf" | "xlsx" | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  function applyPreset(preset: "last7" | "last15" | "lastMonth" | "last90") {
    const r = getPresetRange(preset);
    setCustomStart(r.start);
    setCustomEnd(r.end);
    setError(null);
  }

  async function runExport(format: "pdf" | "xlsx") {
    setError(null);

    if (period === "custom") {
      if (!customStart || !customEnd) {
        setError("Selecciona ambas fechas (Desde y Hasta).");
        return;
      }
      if (customStart > customEnd) {
        setError('La fecha "Desde" no puede ser mayor que "Hasta".');
        return;
      }
    }

    setBusyFormat(format);
    try {
      const txParams = new URLSearchParams();
      txParams.set("period", period);
      txParams.set("limit", "1000");

      const analyticsParams = new URLSearchParams();
      analyticsParams.set("period", period);
      analyticsParams.set("currency", currency);
      analyticsParams.set("scope", "PERSONAL");

      if (period === "custom") {
        const startIso = toStartOfDayIso(customStart);
        const endIso = toEndOfDayIso(customEnd);
        if (startIso) {
          txParams.set("startDate", startIso);
          analyticsParams.set("startDate", startIso);
        }
        if (endIso) {
          txParams.set("endDate", endIso);
          analyticsParams.set("endDate", endIso);
        }
      }

      const [accs, txs, analytics, resale, goals, debts, reminders] =
        await Promise.all([
          apiFetch<AccountsResponse>("/accounts"),
          includeTransactions
            ? apiFetch<TransactionsResponse>(
                `/transactions?${txParams.toString()}`,
              )
            : Promise.resolve({
                items: [],
                pagination: { total: 0, page: 1, limit: 1000, totalPages: 1 },
                summary: {
                  count: 0,
                  incomeByCurrency: { BOB: 0, USD: 0 },
                  expenseByCurrency: { BOB: 0, USD: 0 },
                  netByCurrency: { BOB: 0, USD: 0 },
                },
              }),
          apiFetch<TransactionsAnalyticsResponse>(
            `/transactions/analytics?${analyticsParams.toString()}`,
          ),
          includeInventory
            ? apiFetch<ResaleResponse>(`/resale?status=ALL&currency=${currency}`)
            : Promise.resolve(null),
          includeGoals || includeBills
            ? apiFetch<GoalsOverviewResponse>(`/goals?currency=${currency}`)
            : Promise.resolve(null),
          includeDebts
            ? apiFetch<DebtsResponse>(`/debts?status=ALL&currency=${currency}`)
            : Promise.resolve(null),
          includeReminders
            ? apiFetch<RemindersResponse>("/reminders")
            : Promise.resolve(null),
        ]);

      const periodLabel =
        period === "custom"
          ? formatCustomRangeLabel(customStart, customEnd)
          : PERIOD_OPTIONS.find((p) => p.value === period)?.label || "Este mes";
      const periodSlug =
        period === "custom" ? `${customStart}_a_${customEnd}` : period;

      const userName =
        profile?.nickname ||
        profile?.fullName ||
        profile?.email?.split("@")[0] ||
        "Usuario";

      const payload = {
        userName,
        userEmail: profile?.email || "",
        periodLabel,
        periodSlug,
        currency,
        generatedAt: new Date(),
        accounts: accs.accounts,
        transactions: txs.items,
        analytics,
        resaleItems: resale?.items ?? [],
        resaleSummary: resale?.summary ?? null,
        goals: goals?.goals ?? [],
        recurringExpenses: goals?.recurringExpenses ?? [],
        debts: debts?.items ?? [],
        reminders: reminders?.items ?? [],
        sections: {
          accounts: includeAccounts,
          transactions: includeTransactions,
          inventory: includeInventory,
          goals: includeGoals,
          bills: includeBills,
          debts: includeDebts,
          reminders: includeReminders,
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
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {PERIOD_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setPeriod(opt.value);
                    setError(null);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                    period === opt.value
                      ? "border-emerald-500 bg-emerald-500 text-slate-950"
                      : "border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-600"
                  }`}
                >
                  {opt.value === "custom" && (
                    <CalendarRange className="h-3.5 w-3.5" />
                  )}
                  {opt.label}
                </button>
              ))}
            </div>

            {period === "custom" && (
              <div className="mt-3 space-y-2.5 rounded-xl border border-emerald-500/30 bg-slate-950/70 p-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-400">
                      Desde
                    </label>
                    <input
                      type="date"
                      value={customStart}
                      max={customEnd || undefined}
                      onChange={(e) => setCustomStart(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-400">
                      Hasta
                    </label>
                    <input
                      type="date"
                      value={customEnd}
                      min={customStart || undefined}
                      onChange={(e) => setCustomEnd(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { key: "last7" as const, label: "Últimos 7 días" },
                    { key: "last15" as const, label: "Últimos 15 días" },
                    { key: "lastMonth" as const, label: "Mes pasado" },
                    { key: "last90" as const, label: "Últimos 90 días" },
                  ].map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => applyPreset(p.key)}
                      className="rounded-md border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-300 transition hover:border-emerald-500/50 hover:text-white"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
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
                  label: "Compra y Venta (Lotes y Ganancias)",
                  checked: includeInventory,
                  toggle: setIncludeInventory,
                },
                {
                  label: "Objetivos de Ahorro",
                  checked: includeGoals,
                  toggle: setIncludeGoals,
                },
                {
                  label: "Servicios y Fijos",
                  checked: includeBills,
                  toggle: setIncludeBills,
                },
                {
                  label: "Deudas (Me deben / Debo)",
                  checked: includeDebts,
                  toggle: setIncludeDebts,
                },
                {
                  label: "Recordatorios",
                  checked: includeReminders,
                  toggle: setIncludeReminders,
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
                  Libro multi-hoja con fórmulas automáticas y formato contable.
                </p>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
