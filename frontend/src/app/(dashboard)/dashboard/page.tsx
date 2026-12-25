"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Briefcase,
  CheckCircle2,
  FileBarChart2,
  Loader2,
  Plus,
  Receipt,
  Target,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { useUserProfile } from "@/components/UserProfileContext";
import { UserAvatar } from "@/components/profile/UserAvatar";
import { ReportsModal } from "@/components/reports/ReportsModal";
import { AccountIcon } from "@/components/accounts/AccountIcon";
import { TransferModal } from "@/components/accounts/TransferModal";
import { FinancialRadarSection } from "@/components/dashboard/FinancialRadarSection";
import { CategoryBudgetsCard } from "@/components/transactions/CategoryBudgetsCard";
import { CategoryIcon } from "@/components/transactions/CategoryIcon";
import { ExpenseChartsPanel } from "@/components/transactions/ExpenseChartsPanel";
import { ReceiptLightboxModal } from "@/components/transactions/ReceiptLightboxModal";
import { TransactionFormModal } from "@/components/transactions/TransactionFormModal";
import { apiFetch, getCachedApi } from "@/lib/api";
import {
  ACCOUNT_TYPE_LABELS,
  formatDateTime,
  formatMoney,
} from "@/lib/format";
import type {
  AccountsResponse,
  CategoryItem,
  DebtsResponse,
  GoalsOverviewResponse,
  ResaleResponse,
  TransactionsAnalyticsResponse,
  TransactionsResponse,
} from "@/types/finance";

export default function DashboardPage() {
  const {
    profile,
    loading: profileLoading,
    privacyMode,
    refreshShellStats,
    dataVersion,
  } = useUserProfile();
  const currency = profile?.defaultCurrency ?? "BOB";
  const resaleEnabled = profile?.resaleModuleEnabled !== false;

  const [accountsData, setAccountsData] = useState<AccountsResponse | null>(() =>
    getCachedApi<AccountsResponse>("/accounts"),
  );
  const [categories, setCategories] = useState<CategoryItem[]>(
    () => getCachedApi<CategoryItem[]>("/categories") ?? [],
  );
  const [analytics, setAnalytics] =
    useState<TransactionsAnalyticsResponse | null>(() =>
      getCachedApi<TransactionsAnalyticsResponse>(
        `/transactions/analytics?period=month&currency=${currency}&scope=PERSONAL`,
      ),
    );
  const [recentTx, setRecentTx] = useState<TransactionsResponse | null>(() =>
    getCachedApi<TransactionsResponse>("/transactions?period=all&limit=6"),
  );
  const [resaleData, setResaleData] = useState<ResaleResponse | null>(() =>
    resaleEnabled
      ? getCachedApi<ResaleResponse>(`/resale?status=ALL&currency=${currency}`)
      : null,
  );
  const [goalsData, setGoalsData] = useState<GoalsOverviewResponse | null>(() =>
    getCachedApi<GoalsOverviewResponse>(`/goals?currency=${currency}`),
  );
  const [debtsData, setDebtsData] = useState<DebtsResponse | null>(() =>
    getCachedApi<DebtsResponse>(`/debts?currency=${currency}`),
  );
  const [loading, setLoading] = useState(() => !getCachedApi<AccountsResponse>("/accounts"));
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txModalType, setTxModalType] = useState<"INCOME" | "EXPENSE">("EXPENSE");
  const [transferOpen, setTransferOpen] = useState(false);
  const [reportsOpen, setReportsOpen] = useState(false);
  const [viewingReceipt, setViewingReceipt] = useState<{
    path: string;
    title: string;
    subtitle: string;
  } | null>(null);

  const loadDashboard = useCallback(async () => {
    setError(null);
    try {
      const [accs, cats, stats, latest, resale, goals, debts] =
        await Promise.all([
          apiFetch<AccountsResponse>("/accounts"),
          apiFetch<CategoryItem[]>("/categories"),
          apiFetch<TransactionsAnalyticsResponse>(
            `/transactions/analytics?period=month&currency=${currency}&scope=PERSONAL`,
          ),
          apiFetch<TransactionsResponse>("/transactions?period=all&limit=6"),
          resaleEnabled
            ? apiFetch<ResaleResponse>(`/resale?status=ALL&currency=${currency}`)
            : Promise.resolve(null),
          apiFetch<GoalsOverviewResponse>(`/goals?currency=${currency}`),
          apiFetch<DebtsResponse>(`/debts?currency=${currency}`),
        ]);
      setAccountsData(accs);
      setCategories(cats);
      setAnalytics(stats);
      setRecentTx(latest);
      setResaleData(resale);
      setGoalsData(goals);
      setDebtsData(debts);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo cargar tu resumen financiero.",
      );
    } finally {
      setLoading(false);
    }
  }, [currency, resaleEnabled]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (dataVersion > 0) void loadDashboard();
  }, [dataVersion, loadDashboard]);

  if (loading || (profileLoading && !profile)) {
    return (
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="h-12 w-12 animate-pulse rounded-full bg-slate-800/80" />
            <div className="space-y-2">
              <div className="h-6 w-44 animate-pulse rounded-lg bg-slate-800/80" />
              <div className="h-3.5 w-72 animate-pulse rounded bg-slate-800/60" />
            </div>
          </div>
          <div className="hidden gap-2 sm:flex">
            <div className="h-10 w-28 animate-pulse rounded-lg bg-slate-800/70" />
            <div className="h-10 w-24 animate-pulse rounded-lg bg-slate-800/70" />
            <div className="h-10 w-24 animate-pulse rounded-lg bg-slate-800/70" />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-28 animate-pulse rounded-xl border border-slate-800 bg-[#121826]"
            />
          ))}
        </div>
        <div className="flex items-center justify-center py-8 text-sm text-slate-400">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-400" />
          Cargando tu panel financiero...
        </div>
      </div>
    );
  }

  const firstName =
    profile?.nickname ||
    profile?.fullName?.split(" ")[0] ||
    profile?.email?.split("@")[0] ||
    "Usuario";

  const activeAccounts =
    accountsData?.accounts.filter((a) => !a.isArchived) ?? [];
  const hasAccounts = activeAccounts.length > 0;
  const canTransfer = activeAccounts.length >= 2;
  const hasUsdAccounts = activeAccounts.some((a) => a.currency === "USD");

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-3.5">
          <UserAvatar
            avatarUrl={profile?.avatarUrl}
            name={firstName}
            size="lg"
          />
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-white">Hola, {firstName}</h1>
            <p className="text-sm text-slate-400">
              Panel General: salud financiera, cuentas, servicios, metas, deudas
              y negocio en un solo vistazo.
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 lg:flex-nowrap">
          {hasAccounts ? (
            <>
              <button
                type="button"
                onClick={() => setReportsOpen(true)}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-emerald-500/60 hover:text-white sm:text-sm"
              >
                <FileBarChart2 className="h-4 w-4 shrink-0 text-emerald-400" />
                Reportes
              </button>
              {canTransfer && (
                <button
                  type="button"
                  onClick={() => setTransferOpen(true)}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-sky-500/60 hover:text-white sm:text-sm"
                >
                  <ArrowLeftRight className="h-4 w-4 shrink-0 text-sky-400" />
                  Traspaso
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setTxModalType("INCOME");
                  setTxModalOpen(true);
                }}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 sm:text-sm"
              >
                <Plus className="h-4 w-4 shrink-0" />
                Ingreso
              </button>
              <button
                type="button"
                onClick={() => {
                  setTxModalType("EXPENSE");
                  setTxModalOpen(true);
                }}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-rose-500 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-rose-400 sm:text-sm"
              >
                <Plus className="h-4 w-4 shrink-0" />
                Gasto
              </button>
            </>
          ) : (
            <Link
              href="/accounts"
              className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
            >
              <Plus className="h-4 w-4 shrink-0" />
              Crear mi primera cuenta
            </Link>
          )}
        </div>
      </div>

      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {error && (
        <p className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {error}
        </p>
      )}

      {/* Top KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-[#121826] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Saldo en Cuentas</span>
            <Wallet className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-white">
            {formatMoney(
              accountsData?.summary.totalsByCurrency[currency] ?? 0,
              currency,
              privacyMode,
            )}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {accountsData?.summary.activeCount ?? 0}{" "}
            {(accountsData?.summary.activeCount ?? 0) === 1
              ? "cuenta activa"
              : "cuentas activas"}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#121826] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Ingresos del Mes</span>
            <TrendingUp className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-400">
            {(analytics?.totals.income ?? 0) > 0 ? "+" : ""}
            {formatMoney(analytics?.totals.income ?? 0, currency, privacyMode)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#121826] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Gastos del Mes</span>
            <TrendingDown className="h-4 w-4 text-rose-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-rose-400">
            {(analytics?.totals.expense ?? 0) > 0 ? "-" : ""}
            {formatMoney(analytics?.totals.expense ?? 0, currency, privacyMode)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#121826] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>
              {resaleEnabled ? "Ganancia Compra y Venta (Mes)" : "Balance del Mes"}
            </span>
            <Briefcase className="h-4 w-4 text-amber-400" />
          </div>
          {resaleEnabled ? (
            <>
              <p className="mt-2 text-2xl font-bold text-emerald-400">
                {(resaleData?.summary.profitThisMonth ?? 0) > 0 ? "+" : ""}
                {formatMoney(
                  resaleData?.summary.profitThisMonth ?? 0,
                  currency,
                  privacyMode,
                )}
              </p>
              <p className="mt-1 text-xs text-amber-300">
                En stock:{" "}
                {formatMoney(
                  resaleData?.summary.capitalInStock ?? 0,
                  currency,
                  privacyMode,
                )}{" "}
                ({resaleData?.summary.activeItemsCount ?? 0}{" "}
                {(resaleData?.summary.activeItemsCount ?? 0) === 1
                  ? "producto"
                  : "productos"}
                )
              </p>
            </>
          ) : (
            <p className="mt-2 text-2xl font-bold text-white">
              {formatMoney(analytics?.totals.net ?? 0, currency, privacyMode)}
            </p>
          )}
        </div>
      </div>

      {/* Daily Spending Limit Banner */}
      {goalsData && (
        <section
          className={`flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
            goalsData.dailyBudget.status === "RED"
              ? "border-rose-500/40 bg-rose-500/10"
              : goalsData.dailyBudget.status === "YELLOW"
                ? "border-amber-500/40 bg-amber-500/10"
                : "border-emerald-500/35 bg-emerald-500/10"
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-950/60 text-emerald-400">
              <Target className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-300">
                Límite de gasto seguro hoy{" "}
                {goalsData.dailyBudget.activeGoalsCount > 0
                  ? `(protegiendo ${goalsData.dailyBudget.activeGoalsCount} ${goalsData.dailyBudget.activeGoalsCount === 1 ? "objetivo" : "objetivos"})`
                  : ""}
              </p>
              <p className="text-lg font-bold text-white">
                {formatMoney(
                  goalsData.dailyBudget.dailySpendingLimit,
                  currency,
                  privacyMode,
                )}{" "}
                <span className="text-xs font-normal text-slate-300">
                  · Gastado hoy:{" "}
                  {formatMoney(
                    goalsData.dailyBudget.spentToday,
                    currency,
                    privacyMode,
                  )}
                </span>
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Tu dinero disponible del mes (descontando{" "}
                {(goalsData.dailyBudget.protectedReserve ?? 0) > 0
                  ? `tu reserva intocable de ${formatMoney(goalsData.dailyBudget.protectedReserve ?? 0, currency, privacyMode)}, `
                  : ""}
                servicios pendientes y ahorro de metas) dividido entre los{" "}
                {goalsData.dailyBudget.daysRemainingInMonth}{" "}
                {goalsData.dailyBudget.daysRemainingInMonth === 1
                  ? "día restante"
                  : "días restantes"}
                .
              </p>
            </div>
          </div>

          <Link
            href="/goals"
            className="inline-flex shrink-0 items-center justify-center rounded-lg border border-white/15 bg-slate-950/60 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-900"
          >
            Ver fórmula y objetivos →
          </Link>
        </section>
      )}

      {/* Cross-Module Financial Health Diagnostics, Integral Net Worth Chart & Module Pulse */}
      <FinancialRadarSection
        currency={currency}
        privacyMode={privacyMode}
        resaleEnabled={resaleEnabled}
        accountsData={accountsData}
        analytics={analytics}
        categories={categories}
        goalsData={goalsData}
        debtsData={debtsData}
        resaleData={resaleData}
      />

      {/* Monthly Category Budgets with Traffic-Light Alerts */}
      <CategoryBudgetsCard
        categories={categories}
        currency={currency}
        privacyMode={privacyMode}
        showManageLink
      />

      {/* Charts */}
      <ExpenseChartsPanel analytics={analytics} privacyMode={privacyMode} />

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Accounts snapshot */}
        <section className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">Tus cuentas</h2>
            <Link
              href="/accounts"
              className="text-xs font-medium text-emerald-400 hover:underline"
            >
              Gestionar →
            </Link>
          </div>

          {!accountsData || accountsData.accounts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 py-8 text-center text-sm text-slate-400">
              Aún no agregaste cuentas.{" "}
              <Link
                href="/accounts"
                className="text-emerald-400 hover:underline"
              >
                Crea BCP, Banco Unión o Efectivo aquí
              </Link>
              .
            </div>
          ) : (
            <div className="space-y-2.5">
              {accountsData.accounts.map((acc) => (
                <div
                  key={acc.id}
                  className="flex items-center justify-between rounded-xl border border-slate-800/80 bg-slate-950/60 px-3.5 py-3"
                >
                  <div className="flex items-center gap-3">
                    <div
                      className="flex h-9 w-9 items-center justify-center rounded-lg"
                      style={{
                        backgroundColor: `${acc.color}22`,
                        color: acc.color,
                      }}
                    >
                      <AccountIcon icon={acc.icon} className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-white">
                        {acc.name}
                      </p>
                      <p className="text-xs text-slate-400">
                        {ACCOUNT_TYPE_LABELS[acc.type]}
                      </p>
                    </div>
                  </div>
                  <p className="text-sm font-bold text-white">
                    {formatMoney(acc.currentBalance, acc.currency, privacyMode)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Recent movements */}
        <section className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">
              Últimos movimientos
            </h2>
            <Link
              href="/transactions"
              className="text-xs font-medium text-emerald-400 hover:underline"
            >
              Ver todos →
            </Link>
          </div>

          {!recentTx || recentTx.items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 py-8 text-center text-sm text-slate-400">
              Aún no registraste movimientos.
            </div>
          ) : (
            <div className="space-y-2.5">
              {recentTx.items.map((tx) => {
                const isTransfer = tx.type === "TRANSFER";
                const isAdjustment = tx.scope === "ADJUSTMENT";
                const isIncome =
                  tx.type === "INCOME" || tx.type === "RESALE_SALE";
                return (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-950/60 px-3.5 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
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
                          <ArrowLeftRight className="h-3.5 w-3.5" />
                        ) : tx.category ? (
                          <CategoryIcon
                            icon={tx.category.icon}
                            className="h-3.5 w-3.5"
                          />
                        ) : isIncome ? (
                          <ArrowDownLeft className="h-3.5 w-3.5" />
                        ) : (
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-sm font-medium text-white">
                            {tx.description}
                          </p>
                          {isAdjustment && (
                            <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-semibold text-slate-300">
                              Ajuste
                            </span>
                          )}
                        </div>
                        <p className="truncate text-xs text-slate-400">
                          {tx.account.name} · {formatDateTime(tx.date)}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {tx.receiptUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setViewingReceipt({
                              path: tx.receiptUrl!,
                              title: tx.description,
                              subtitle: `${tx.account.name} · ${formatMoney(tx.amount, tx.currency, privacyMode)} · ${formatDateTime(tx.date)}`,
                            })
                          }
                          className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-1.5 text-emerald-400 transition hover:bg-emerald-500/20"
                          title="Ver comprobante / QR"
                        >
                          <Receipt className="h-3.5 w-3.5" />
                        </button>
                      )}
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
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <TransactionFormModal
        open={txModalOpen}
        initialType={txModalType}
        accounts={accountsData?.accounts ?? []}
        categories={categories}
        onClose={() => setTxModalOpen(false)}
        onSaved={(msg) => {
          setToast(msg);
          window.setTimeout(() => setToast(null), 6000);
          loadDashboard();
          refreshShellStats();
        }}
      />

      <TransferModal
        open={transferOpen}
        accounts={accountsData?.accounts ?? []}
        onClose={() => setTransferOpen(false)}
        onSuccess={(msg) => {
          setToast(msg);
          window.setTimeout(() => setToast(null), 5000);
          loadDashboard();
          refreshShellStats();
        }}
      />

      <ReportsModal
        open={reportsOpen}
        profile={profile}
        hasUsdAccounts={hasUsdAccounts}
        onClose={() => setReportsOpen(false)}
        onExported={(msg) => {
          setToast(msg);
          window.setTimeout(() => setToast(null), 4500);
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
