"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CalendarRange,
  CheckCircle2,
  Download,
  Loader2,
  Pencil,
  Plus,
  Receipt,
  Search,
  Tags,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { TransferModal } from "@/components/accounts/TransferModal";
import { CategoriesModal } from "@/components/transactions/CategoriesModal";
import { CategoryBudgetsCard } from "@/components/transactions/CategoryBudgetsCard";
import { CategoryIcon } from "@/components/transactions/CategoryIcon";
import { ExpenseChartsPanel } from "@/components/transactions/ExpenseChartsPanel";
import { ReceiptLightboxModal } from "@/components/transactions/ReceiptLightboxModal";
import { TransactionFormModal } from "@/components/transactions/TransactionFormModal";
import { useUserProfile } from "@/components/UserProfileContext";
import { apiFetch, getCachedApi } from "@/lib/api";
import {
  formatCustomRangeLabel,
  getDefaultCustomRange,
  getPresetRange,
  toEndOfDayIso,
  toStartOfDayIso,
} from "@/lib/dateRange";
import { formatDateTime, formatMoney } from "@/lib/format";
import { exportTransactionsExcel } from "@/lib/reports";
import {
  deleteReceiptPhoto,
  isPdfReceiptPath,
  parseReceiptPaths,
} from "@/lib/storage";
import type {
  AccountsResponse,
  CategoryItem,
  Currency,
  PeriodFilter,
  TransactionItem,
  TransactionsAnalyticsResponse,
  TransactionsResponse,
} from "@/types/finance";

const PERIOD_OPTIONS: Array<{ value: PeriodFilter; label: string }> = [
  { value: "today", label: "Hoy" },
  { value: "week", label: "Semana" },
  { value: "month", label: "Este mes" },
  { value: "all", label: "Todo" },
  { value: "custom", label: "Desde – Hasta" },
];

const SCOPE_OPTIONS: Array<{
  value: "ALL" | "PERSONAL" | "RESALE" | "ADJUSTMENT";
  label: string;
}> = [
  { value: "ALL", label: "Todos" },
  { value: "PERSONAL", label: "Personal" },
  { value: "RESALE", label: "Compra y Venta" },
  { value: "ADJUSTMENT", label: "Ajustes" },
];

export default function TransactionsPage() {
  const { profile, privacyMode, refreshShellStats, dataVersion } = useUserProfile();
  const defaultRange = useMemo(() => getDefaultCustomRange(), []);
  const [period, setPeriod] = useState<PeriodFilter>("today");
  const [customStart, setCustomStart] = useState(defaultRange.start);
  const [customEnd, setCustomEnd] = useState(defaultRange.end);
  const [scope, setScope] = useState<
    "ALL" | "PERSONAL" | "RESALE" | "ADJUSTMENT"
  >("ALL");
  const [accountFilter, setAccountFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [transferOpen, setTransferOpen] = useState(false);
  const [currency, setCurrency] = useState<Currency>("BOB");
  const [search, setSearch] = useState("");
  const [exportingExcel, setExportingExcel] = useState(false);
  const [viewingReceipt, setViewingReceipt] = useState<{
    path: string;
    title: string;
    subtitle: string;
  } | null>(null);

  const [accountsRes, setAccountsRes] = useState<AccountsResponse | null>(() =>
    getCachedApi<AccountsResponse>("/accounts"),
  );
  const [categories, setCategories] = useState<CategoryItem[]>(
    () => getCachedApi<CategoryItem[]>("/categories") ?? [],
  );
  const [txRes, setTxRes] = useState<TransactionsResponse | null>(() =>
    getCachedApi<TransactionsResponse>("/transactions?period=today&scope=ALL&limit=60"),
  );
  const [analytics, setAnalytics] =
    useState<TransactionsAnalyticsResponse | null>(() =>
      getCachedApi<TransactionsAnalyticsResponse>(
        "/transactions/analytics?period=today&currency=BOB&scope=PERSONAL",
      ),
    );

  const [loading, setLoading] = useState(
    () =>
      !getCachedApi<TransactionsResponse>(
        "/transactions?period=today&scope=ALL&limit=60",
      ),
  );
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Modals
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txModalType, setTxModalType] = useState<"INCOME" | "EXPENSE">("EXPENSE");
  const [txModalCategoryId, setTxModalCategoryId] = useState<string | null>(null);
  const [editingTx, setEditingTx] = useState<TransactionItem | null>(null);
  const [categoriesModalOpen, setCategoriesModalOpen] = useState(false);

  // Delete inline confirmation
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((current) => (current === message ? null : current));
    }, 6000);
  }, []);

  const loadMeta = useCallback(async () => {
    const [accs, cats] = await Promise.all([
      apiFetch<AccountsResponse>("/accounts"),
      apiFetch<CategoryItem[]>("/categories"),
    ]);
    setAccountsRes(accs);
    setCategories(cats);
  }, []);

  const buildTxParams = useCallback(
    (page = 1) => {
      const params = new URLSearchParams();
      params.set("period", period);
      params.set("scope", scope);
      params.set("limit", "60");
      if (page > 1) params.set("page", String(page));
      if (accountFilter) params.set("accountId", accountFilter);
      if (categoryFilter) params.set("categoryId", categoryFilter);
      if (typeFilter) params.set("type", typeFilter);
      if (search.trim()) params.set("search", search.trim());
      if (period === "custom") {
        const startIso = toStartOfDayIso(customStart);
        const endIso = toEndOfDayIso(customEnd);
        if (startIso) params.set("startDate", startIso);
        if (endIso) params.set("endDate", endIso);
      }
      return params;
    },
    [
      period,
      scope,
      accountFilter,
      categoryFilter,
      typeFilter,
      search,
      customStart,
      customEnd,
    ],
  );

  const loadTransactions = useCallback(async () => {
    if (period === "custom" && customStart && customEnd && customStart > customEnd) {
      setError('La fecha "Desde" no puede ser mayor que "Hasta".');
      return;
    }

    const params = buildTxParams(1);

    const analyticsParams = new URLSearchParams();
    analyticsParams.set("period", period);
    analyticsParams.set("currency", currency);
    analyticsParams.set("scope", "PERSONAL");

    if (period === "custom") {
      const startIso = toStartOfDayIso(customStart);
      const endIso = toEndOfDayIso(customEnd);
      if (startIso) analyticsParams.set("startDate", startIso);
      if (endIso) analyticsParams.set("endDate", endIso);
    }

    const [list, stats] = await Promise.all([
      apiFetch<TransactionsResponse>(`/transactions?${params.toString()}`),
      apiFetch<TransactionsAnalyticsResponse>(
        `/transactions/analytics?${analyticsParams.toString()}`,
      ),
    ]);
    setTxRes(list);
    setAnalytics(stats);
  }, [buildTxParams, period, customStart, customEnd, currency]);

  async function handleLoadMore() {
    if (!txRes || loadingMore) return;
    if (txRes.pagination.page >= txRes.pagination.totalPages) return;
    setLoadingMore(true);
    setError(null);
    try {
      const nextPage = txRes.pagination.page + 1;
      const params = buildTxParams(nextPage);
      const nextRes = await apiFetch<TransactionsResponse>(
        `/transactions?${params.toString()}`,
      );
      setTxRes((prev) => {
        if (!prev) return nextRes;
        const seen = new Set(prev.items.map((item) => item.id));
        const merged = [
          ...prev.items,
          ...nextRes.items.filter((item) => !seen.has(item.id)),
        ];
        return {
          ...nextRes,
          items: merged,
        };
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudieron cargar más movimientos.",
      );
    } finally {
      setLoadingMore(false);
    }
  }

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      await Promise.all([loadMeta(), loadTransactions()]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudieron cargar los movimientos.",
      );
    } finally {
      setLoading(false);
    }
  }, [loadMeta, loadTransactions]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (dataVersion > 0) void loadAll();
  }, [dataVersion, loadAll]);

  async function handleDelete(tx: TransactionItem) {
    setBusyId(tx.id);
    setError(null);
    try {
      await apiFetch(`/transactions/${tx.id}`, { method: "DELETE" });
      if (tx.receiptUrl) {
        void deleteReceiptPhoto(tx.receiptUrl);
      }
      setConfirmDeleteId(null);
      showToast("Movimiento eliminado y saldo restaurado en tu cuenta.");
      await Promise.all([loadAll(), refreshShellStats()]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo eliminar el movimiento.",
      );
    } finally {
      setBusyId(null);
    }
  }

  const activeAccounts = useMemo(
    () => accountsRes?.accounts.filter((a) => !a.isArchived) ?? [],
    [accountsRes],
  );
  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === "EXPENSE"),
    [categories],
  );
  const hasUsdAccounts = useMemo(
    () => activeAccounts.some((a) => a.currency === "USD"),
    [activeAccounts],
  );

  function openQuickModal(
    type: "INCOME" | "EXPENSE",
    categoryId: string | null = null,
  ) {
    setEditingTx(null);
    setTxModalType(type);
    setTxModalCategoryId(categoryId);
    setTxModalOpen(true);
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Ingresos, Egresos y Categorías
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Registra en segundos en qué gastas (pasajes, comida, servicios) y
            controla cuánto sale de cada banco.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!txRes || txRes.items.length === 0 || exportingExcel}
            onClick={async () => {
              if (!txRes) return;
              setExportingExcel(true);
              setError(null);
              try {
                let itemsToExport = txRes.items;
                if (txRes.pagination.total > txRes.items.length) {
                  const params = new URLSearchParams();
                  params.set("period", period);
                  params.set("scope", scope);
                  params.set("limit", "1000");
                  if (accountFilter) params.set("accountId", accountFilter);
                  if (categoryFilter) params.set("categoryId", categoryFilter);
                  if (typeFilter) params.set("type", typeFilter);
                  if (search.trim()) params.set("search", search.trim());
                  if (period === "custom") {
                    const startIso = toStartOfDayIso(customStart);
                    const endIso = toEndOfDayIso(customEnd);
                    if (startIso) params.set("startDate", startIso);
                    if (endIso) params.set("endDate", endIso);
                  }
                  const full = await apiFetch<TransactionsResponse>(
                    `/transactions?${params.toString()}`,
                  );
                  itemsToExport = full.items;
                }

                const periodLabel =
                  period === "custom"
                    ? formatCustomRangeLabel(customStart, customEnd)
                    : PERIOD_OPTIONS.find((p) => p.value === period)?.label ||
                      period;
                const exportSlug =
                  period === "custom" ? `${customStart}_a_${customEnd}` : period;
                const activeFilters: string[] = [];
                if (scope !== "ALL") {
                  const sLabel =
                    SCOPE_OPTIONS.find((s) => s.value === scope)?.label || scope;
                  activeFilters.push(`Módulo: ${sLabel}`);
                }
                if (accountFilter) {
                  const accName = accountsRes?.accounts.find(
                    (a) => a.id === accountFilter,
                  )?.name;
                  if (accName) activeFilters.push(`Cuenta: ${accName}`);
                }
                if (categoryFilter) {
                  const catName = categories.find(
                    (c) => c.id === categoryFilter,
                  )?.name;
                  if (catName) activeFilters.push(`Categoría: ${catName}`);
                }
                if (search.trim()) {
                  activeFilters.push(`Búsqueda: "${search.trim()}"`);
                }

                const userName =
                  profile?.nickname ||
                  profile?.fullName ||
                  profile?.email?.split("@")[0] ||
                  undefined;

                await exportTransactionsExcel(itemsToExport, exportSlug, {
                  periodLabel,
                  filterSummary:
                    activeFilters.length > 0
                      ? activeFilters.join(", ")
                      : undefined,
                  userName,
                });
                showToast(
                  "Excel ejecutivo (.xlsx) descargado con Movimientos y Resumen por Cuenta/Categoría.",
                );
              } catch {
                setError("No se pudo generar el archivo Excel.");
              } finally {
                setExportingExcel(false);
              }
            }}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm font-medium text-slate-200 transition hover:border-emerald-500/50 hover:text-white disabled:opacity-40"
            title="Descargar reporte en Excel (.xlsx)"
          >
            {exportingExcel ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-emerald-400" />
            ) : (
              <Download className="h-4 w-4 shrink-0 text-emerald-400" />
            )}
            Excel
          </button>

          <button
            type="button"
            onClick={() => setCategoriesModalOpen(true)}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm font-medium text-slate-200 transition hover:border-slate-500 hover:text-white"
          >
            <Tags className="h-4 w-4 shrink-0 text-amber-400" />
            Categorías
          </button>

          {activeAccounts.length >= 2 && (
            <button
              type="button"
              onClick={() => setTransferOpen(true)}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm font-medium text-slate-200 transition hover:border-sky-500/60 hover:text-white"
            >
              <ArrowLeftRight className="h-4 w-4 shrink-0 text-sky-400" />
              Traspaso
            </button>
          )}

          <button
            type="button"
            disabled={activeAccounts.length === 0}
            onClick={() => openQuickModal("INCOME")}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-45"
          >
            <Plus className="h-4 w-4 shrink-0" />
            Ingreso
          </button>

          <button
            type="button"
            disabled={activeAccounts.length === 0}
            onClick={() => openQuickModal("EXPENSE")}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-rose-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-rose-400 disabled:opacity-45"
          >
            <Plus className="h-4 w-4 shrink-0" />
            Gasto
          </button>
        </div>
      </div>

      {/* No accounts warning */}
      {!loading && activeAccounts.length === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          <span>
            Primero crea al menos una cuenta (BCP, Banco Unión o Efectivo) para
            poder registrar gastos e ingresos.
          </span>
          <Link
            href="/accounts"
            className="rounded-lg bg-amber-400 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300"
          >
            Ir a crear cuenta →
          </Link>
        </div>
      )}

      {/* Quick 1-click Expense Shortcuts */}
      {activeAccounts.length > 0 && expenseCategories.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800/80 bg-[#121826] px-4 py-3">
          <span className="text-xs font-semibold text-slate-400">
            Gasto rápido:
          </span>
          {expenseCategories.slice(0, 6).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => openQuickModal("EXPENSE", cat.id)}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-950 px-3 py-1 text-xs font-medium text-slate-200 transition hover:border-rose-400/60 hover:text-white"
            >
              <span style={{ color: cat.color }}>
                <CategoryIcon icon={cat.icon} className="h-3.5 w-3.5" />
              </span>
              + {cat.name}
            </button>
          ))}
        </div>
      )}

      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {/* Compact monthly budget alerts banner (>= 80% or >= 100%) */}
      {!loading && (
        <CategoryBudgetsCard
          compact
          categories={categories}
          currency={currency}
          privacyMode={privacyMode}
        />
      )}

      {/* Period & Currency bar */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap rounded-xl border border-slate-800 bg-[#121826] p-1">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setPeriod(opt.value)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  period === opt.value
                    ? "bg-emerald-500 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {opt.value === "custom" && (
                  <CalendarRange className="h-3.5 w-3.5" />
                )}
                {opt.label}
              </button>
            ))}
          </div>

          {hasUsdAccounts && (
            <div className="inline-flex rounded-xl border border-slate-800 bg-[#121826] p-1">
              {(["BOB", "USD"] as Currency[]).map((cur) => (
                <button
                  key={cur}
                  type="button"
                  onClick={() => setCurrency(cur)}
                  className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                    currency === cur
                      ? "bg-sky-500 text-slate-950"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {cur === "BOB" ? "Bs" : "USD"}
                </button>
              ))}
            </div>
          )}
        </div>

        {period === "custom" && (
          <div className="flex flex-col gap-3 rounded-xl border border-emerald-500/30 bg-[#121826] p-3.5 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
            <div className="grid grid-cols-2 gap-3 sm:flex sm:items-end">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-400">
                  Desde
                </label>
                <input
                  type="date"
                  value={customStart}
                  max={customEnd || undefined}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-white outline-none focus:border-emerald-500"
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
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-white outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-500">Atajos:</span>
              {[
                { key: "last7" as const, label: "7 días" },
                { key: "last15" as const, label: "15 días" },
                { key: "lastMonth" as const, label: "Mes pasado" },
                { key: "last90" as const, label: "90 días" },
              ].map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => {
                    const r = getPresetRange(p.key);
                    setCustomStart(r.start);
                    setCustomEnd(r.end);
                  }}
                  className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:border-emerald-500/50 hover:text-white"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* KPIs */}
      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-[#121826] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Ingresos del período</span>
            <TrendingUp className="h-4 w-4 text-emerald-400" />
          </div>
          {loading && !analytics ? (
            <div className="mt-2 h-8 w-32 animate-pulse rounded-lg bg-slate-800/80" />
          ) : (
            <p className="mt-2 text-2xl font-bold text-emerald-400">
              {(analytics?.totals.income ?? 0) > 0 ? "+" : ""}
              {formatMoney(analytics?.totals.income ?? 0, currency, privacyMode)}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#121826] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Gastos personales</span>
            <TrendingDown className="h-4 w-4 text-rose-400" />
          </div>
          {loading && !analytics ? (
            <div className="mt-2 h-8 w-32 animate-pulse rounded-lg bg-slate-800/80" />
          ) : (
            <p className="mt-2 text-2xl font-bold text-rose-400">
              {(analytics?.totals.expense ?? 0) > 0 ? "-" : ""}
              {formatMoney(analytics?.totals.expense ?? 0, currency, privacyMode)}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#121826] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Balance neto</span>
            <Wallet className="h-4 w-4 text-sky-400" />
          </div>
          {loading && !analytics ? (
            <div className="mt-2 h-8 w-32 animate-pulse rounded-lg bg-slate-800/80" />
          ) : (
            <>
              <p
                className={`mt-2 text-2xl font-bold ${
                  (analytics?.totals.net ?? 0) >= 0
                    ? "text-white"
                    : "text-rose-400"
                }`}
              >
                {(analytics?.totals.net ?? 0) >= 0 ? "+" : ""}
                {formatMoney(analytics?.totals.net ?? 0, currency, privacyMode)}
              </p>
              {(analytics?.totals.income ?? 0) > 0 && (
                <p className="mt-1 text-xs text-slate-400">
                  Tasa de ahorro: {analytics?.totals.savingsRate}%
                </p>
              )}
            </>
          )}
        </div>
      </section>

      {/* Analytics charts */}
      <ExpenseChartsPanel analytics={analytics} privacyMode={privacyMode} />

      {/* History + Filters */}
      <section className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-base font-semibold text-white">
              Historial de movimientos
            </h2>
            <p className="text-xs text-slate-400">
              {txRes && txRes.items.length < txRes.pagination.total
                ? `Mostrando ${txRes.items.length} de ${txRes.pagination.total} registros con tus filtros.`
                : `${txRes?.pagination.total ?? 0} registros encontrados con tus filtros.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-medium text-slate-500">
              Origen:
            </span>
            {SCOPE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setScope(opt.value);
                  if (opt.value !== "ALL" && typeFilter === "TRANSFER") {
                    setTypeFilter("");
                  }
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition ${
                  scope === opt.value
                    ? "bg-slate-700 text-white"
                    : "bg-slate-950 text-slate-400 hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Prominent Type Tabs: Todos | Gastos | Ingresos | Traspasos */}
        <div className="mb-3 grid grid-cols-2 gap-1.5 rounded-xl border border-slate-800 bg-slate-950 p-1 sm:grid-cols-4">
          {[
            {
              value: "",
              label: "Todos",
              activeClass: "bg-slate-700 text-white",
            },
            {
              value: "EXPENSE",
              label: "Gastos",
              activeClass: "bg-rose-500 text-white",
            },
            {
              value: "INCOME",
              label: "Ingresos",
              activeClass: "bg-emerald-500 text-slate-950",
            },
            {
              value: "TRANSFER",
              label: "Traspasos",
              activeClass: "bg-sky-500 text-slate-950",
            },
          ].map((tab) => {
            const active = typeFilter === tab.value;
            return (
              <button
                key={tab.value || "ALL"}
                type="button"
                onClick={() => {
                  setTypeFilter(tab.value);
                  if (tab.value === "TRANSFER" && scope !== "ALL") {
                    setScope("ALL");
                  }
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  active
                    ? tab.activeClass
                    : "text-slate-400 hover:bg-slate-900 hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Filter bar */}
        <div className="mb-4 grid gap-2.5 sm:grid-cols-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por descripción o nota..."
              className="w-full rounded-lg border border-slate-800 bg-slate-950 py-2 pr-3 pl-9 text-xs text-white outline-none focus:border-emerald-500"
            />
          </div>

          <select
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
          >
            <option value="">Todas las cuentas / bancos</option>
            {activeAccounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name} ({acc.currency === "USD" ? "USD" : "Bs"})
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
          >
            <option value="">Todas las categorías</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name} ({cat.type === "INCOME" ? "Ingreso" : "Gasto"})
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-12 text-sm text-slate-400">
            <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-400" />
            Cargando movimientos...
          </div>
        ) : !txRes || txRes.items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 px-4 py-10 text-center text-sm text-slate-400">
            <p>
              {period === "today"
                ? "Aún no registraste movimientos hoy."
                : "No hay movimientos con los filtros seleccionados."}
            </p>
            {period === "today" && (
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setPeriod("week")}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-emerald-500/50 hover:text-white"
                >
                  Ver esta semana
                </button>
                <button
                  type="button"
                  onClick={() => setPeriod("month")}
                  className="rounded-lg bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25"
                >
                  Ver este mes
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {txRes.items.map((tx) => {
              const isTransfer = tx.type === "TRANSFER";
              const isAdjustment = tx.scope === "ADJUSTMENT";
              const isGoalLinked =
                Boolean(tx.goalId) ||
                tx.type === "GOAL_CONTRIBUTION" ||
                tx.type === "GOAL_WITHDRAWAL";
              const isIncome =
                tx.type === "INCOME" || tx.type === "RESALE_SALE";
              const isEditable =
                !isAdjustment &&
                !isGoalLinked &&
                !tx.resaleItemId &&
                tx.scope === "PERSONAL" &&
                (tx.type === "INCOME" || tx.type === "EXPENSE");
              const isConfirming = confirmDeleteId === tx.id;
              const isBusy = busyId === tx.id;

              return (
                <div
                  key={tx.id}
                  className="flex flex-col gap-2.5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                      style={{
                        backgroundColor: isTransfer
                          ? "#38bdf822"
                          : tx.category
                            ? `${tx.category.color}22`
                            : isIncome
                              ? "#10b98122"
                              : "#f43f5e22",
                        color: isTransfer
                          ? "#38bdf8"
                          : tx.category
                            ? tx.category.color
                            : isIncome
                              ? "#10b981"
                              : "#f43f5e",
                      }}
                    >
                      {isTransfer ? (
                        <ArrowLeftRight className="h-4 w-4" />
                      ) : tx.category ? (
                        <CategoryIcon
                          icon={tx.category.icon}
                          className="h-4 w-4"
                        />
                      ) : isIncome ? (
                        <ArrowDownLeft className="h-4 w-4" />
                      ) : (
                        <ArrowUpRight className="h-4 w-4" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold text-white">
                          {tx.description}
                        </p>
                        {tx.category && (
                          <span
                            className="rounded-md px-2 py-0.5 text-[10px] font-medium"
                            style={{
                              backgroundColor: `${tx.category.color}20`,
                              color: tx.category.color,
                            }}
                          >
                            {tx.category.name}
                          </span>
                        )}
                        {isTransfer && (
                          <span className="rounded-md bg-sky-500/15 px-2 py-0.5 text-[10px] font-medium text-sky-300">
                            Traspaso
                          </span>
                        )}
                        {!isTransfer && (tx.scope === "TRANSFER" || isGoalLinked) && (
                          <span className="rounded-md bg-sky-500/15 px-2 py-0.5 text-[10px] font-medium text-sky-300">
                            {isGoalLinked ? "Objetivo" : "Préstamo / Deuda"}
                          </span>
                        )}
                        {isAdjustment && (
                          <span className="rounded-md bg-slate-700/80 px-2 py-0.5 text-[10px] font-medium text-slate-300">
                            Ajuste de saldo
                          </span>
                        )}
                        {tx.receiptUrl && (() => {
                          const files = parseReceiptPaths(tx.receiptUrl);
                          const label =
                            files.length > 1
                              ? `${files.length} archivos`
                              : isPdfReceiptPath(files[0])
                                ? "Factura PDF"
                                : "Comprobante";
                          return (
                            <button
                              type="button"
                              onClick={() =>
                                setViewingReceipt({
                                  path: tx.receiptUrl!,
                                  title: tx.description,
                                  subtitle: `${tx.account.name} · ${formatMoney(tx.amount, tx.currency, privacyMode)} · ${formatDateTime(tx.date)}`,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
                              title="Ver comprobante / factura"
                            >
                              <Receipt className="h-3 w-3" />
                              {label}
                            </button>
                          );
                        })()}
                      </div>
                      <p className="truncate text-xs text-slate-400">
                        <span style={{ color: tx.account.color }}>
                          {tx.account.name}
                        </span>
                        {tx.destinationAccount
                          ? ` → ${tx.destinationAccount.name}`
                          : ""}
                        {" · "}
                        {formatDateTime(tx.date)}
                        {tx.notes ? ` · ${tx.notes}` : ""}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:justify-end">
                    <span
                      className={`text-sm font-bold ${
                        isAdjustment
                          ? "text-slate-300"
                          : isTransfer
                            ? "text-sky-300"
                            : isIncome
                              ? "text-emerald-400"
                              : "text-rose-400"
                      }`}
                    >
                      {isTransfer ? "" : isIncome ? "+" : "-"}
                      {formatMoney(tx.amount, tx.currency, privacyMode)}
                    </span>

                    {isEditable &&
                      (isConfirming ? (
                        <div className="flex items-center gap-1.5 text-xs">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded border border-slate-700 px-2 py-1 text-slate-300 hover:bg-slate-800"
                          >
                            No
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDelete(tx)}
                            className="rounded bg-rose-500 px-2.5 py-1 font-semibold text-white hover:bg-rose-400 disabled:opacity-50"
                          >
                            {isBusy ? "..." : "Borrar"}
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTx(tx);
                              setTxModalOpen(true);
                            }}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                            title="Editar movimiento"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(tx.id)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                            title="Eliminar movimiento"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Load more pagination button when more than 60 records match */}
        {!loading &&
          txRes &&
          txRes.pagination.page < txRes.pagination.totalPages && (
            <div className="mt-4 flex flex-col items-center gap-2 border-t border-slate-800/80 pt-4">
              <p className="text-xs text-slate-400">
                Mostrando {txRes.items.length} de {txRes.pagination.total}{" "}
                movimientos
              </p>
              <button
                type="button"
                disabled={loadingMore}
                onClick={handleLoadMore}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-5 py-2 text-xs font-semibold text-slate-200 transition hover:border-emerald-500/60 hover:text-white disabled:opacity-50"
              >
                {loadingMore && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
                )}
                {loadingMore
                  ? "Cargando más..."
                  : `Cargar más movimientos (${txRes.pagination.total - txRes.items.length} restantes)`}
              </button>
            </div>
          )}
      </section>

      {/* Modals */}
      <TransactionFormModal
        open={txModalOpen}
        initialType={txModalType}
        initialCategoryId={txModalCategoryId}
        transactionToEdit={editingTx}
        accounts={accountsRes?.accounts ?? []}
        categories={categories}
        onClose={() => {
          setTxModalOpen(false);
          setEditingTx(null);
        }}
        onSaved={(msg) => {
          showToast(msg);
          loadAll();
          refreshShellStats();
        }}
      />

      <TransferModal
        open={transferOpen}
        accounts={accountsRes?.accounts ?? []}
        onClose={() => setTransferOpen(false)}
        onSuccess={(msg) => {
          showToast(msg);
          loadAll();
          refreshShellStats();
        }}
      />

      <CategoriesModal
        open={categoriesModalOpen}
        categories={categories}
        defaultCurrency={currency}
        onClose={() => setCategoriesModalOpen(false)}
        onChanged={(msg) => {
          showToast(msg);
          loadAll();
        }}
      />

      <ReceiptLightboxModal
        receiptPath={viewingReceipt?.path ?? null}
        title={viewingReceipt?.title}
        subtitle={viewingReceipt?.subtitle}
        onClose={() => setViewingReceipt(null)}
      />
    </div>
  );
}
