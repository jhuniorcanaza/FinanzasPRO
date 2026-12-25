"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  Flame,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Receipt,
  Repeat,
  Target,
  Trash2,
  Zap,
} from "lucide-react";
import { PayBillModal } from "@/components/bills/PayBillModal";
import { RecurringExpenseModal } from "@/components/goals/RecurringExpenseModal";
import { useUserProfile } from "@/components/UserProfileContext";
import { apiFetch, getCachedApi } from "@/lib/api";
import { formatDateTime, formatMoney } from "@/lib/format";
import type {
  AccountsResponse,
  Currency,
  GoalsOverviewResponse,
  RecurringExpenseItem,
} from "@/types/finance";

type BillFilter = "ALL" | "PENDING" | "FIXED" | "VARIABLE" | "PAID";

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("es-BO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
}

export default function BillsPage() {
  const { profile, privacyMode, refreshShellStats, dataVersion } = useUserProfile();
  const [currency, setCurrency] = useState<Currency>(
    profile?.defaultCurrency ?? "BOB",
  );
  const [filter, setFilter] = useState<BillFilter>("ALL");

  const [overview, setOverview] = useState<GoalsOverviewResponse | null>(() =>
    getCachedApi<GoalsOverviewResponse>(`/goals?currency=${currency}`),
  );
  const [accountsRes, setAccountsRes] = useState<AccountsResponse | null>(() =>
    getCachedApi<AccountsResponse>("/accounts"),
  );
  const [loading, setLoading] = useState(
    () => !getCachedApi<GoalsOverviewResponse>(`/goals?currency=${currency}`),
  );
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingBill, setEditingBill] = useState<RecurringExpenseItem | null>(
    null,
  );
  const [payingBill, setPayingBill] = useState<RecurringExpenseItem | null>(
    null,
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});

  async function handleCopyField(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 1800);
    } catch {}
  }

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 5500);
  }, []);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [ov, accs] = await Promise.all([
        apiFetch<GoalsOverviewResponse>(`/goals?currency=${currency}`),
        apiFetch<AccountsResponse>("/accounts"),
      ]);
      setOverview(ov);
      setAccountsRes(accs);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudieron cargar tus servicios y pagos fijos.",
      );
    } finally {
      setLoading(false);
    }
  }, [currency]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (dataVersion > 0) void loadData();
  }, [dataVersion, loadData]);

  async function handleToggleActive(item: RecurringExpenseItem) {
    setBusyId(item.id);
    try {
      await apiFetch(`/goals/recurring/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !item.isActive }),
      });
      await Promise.all([loadData(), refreshShellStats()]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo actualizar el servicio.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(item: RecurringExpenseItem) {
    setBusyId(item.id);
    try {
      await apiFetch(`/goals/recurring/${item.id}`, { method: "DELETE" });
      setConfirmDeleteId(null);
      showToast(`Servicio "${item.name}" eliminado.`);
      await Promise.all([loadData(), refreshShellStats()]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo eliminar el servicio.",
      );
    } finally {
      setBusyId(null);
    }
  }

  const bills = useMemo(
    () => overview?.recurringExpenses ?? [],
    [overview?.recurringExpenses],
  );

  const filteredBills = useMemo(() => {
    return bills.filter((b) => {
      if (filter === "PENDING") return b.isActive && b.isPendingThisMonth;
      if (filter === "FIXED") return b.billingType === "FIXED";
      if (filter === "VARIABLE") return b.billingType === "VARIABLE";
      if (filter === "PAID") return b.isActive && !b.isPendingThisMonth;
      return true;
    });
  }, [bills, filter]);

  const overdueCount = useMemo(
    () => bills.filter((b) => b.isActive && b.billStatus === "OVERDUE").length,
    [bills],
  );
  const dueSoonCount = useMemo(
    () => bills.filter((b) => b.isActive && b.billStatus === "DUE_SOON").length,
    [bills],
  );

  const hasUsd = useMemo(
    () =>
      (accountsRes?.accounts.some((a) => !a.isArchived && a.currency === "USD") ??
        false) ||
      currency === "USD",
    [accountsRes, currency],
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Servicios y Pagos Mensuales
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Controla planes fijos (Internet, alquiler) y servicios variables por
            consumo (Luz, Agua, Gas). Paga 1 o varios meses acumulados y recibe
            avisos automáticos 3 días antes de cada vencimiento.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasUsd && (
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

          <button
            type="button"
            onClick={() => {
              setEditingBill(null);
              setFormOpen(true);
            }}
            className="inline-flex w-full shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 sm:w-auto"
          >
            <Plus className="h-4 w-4 shrink-0" />
            Nuevo servicio / pago
          </button>
        </div>
      </div>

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

      {/* KPI Strip */}
      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-[#121826] p-5">
          <p className="text-xs font-medium text-slate-400">
            Total mensual estimado
          </p>
          <p className="mt-2 text-2xl font-bold text-white">
            {formatMoney(
              overview?.dailyBudget.fixedExpensesMonthly ?? 0,
              currency,
              privacyMode,
            )}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {(() => {
              const activeCount = bills.filter((b) => b.isActive).length;
              return `${activeCount} ${activeCount === 1 ? "servicio activo" : "servicios activos"}`;
            })()}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#121826] p-5">
          <p className="text-xs font-medium text-slate-400">
            Pendiente por pagar (incluye atrasos)
          </p>
          <p className="mt-2 text-2xl font-bold text-amber-400">
            {formatMoney(
              overview?.dailyBudget.fixedExpensesRemaining ?? 0,
              currency,
              privacyMode,
            )}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Reservado automáticamente en tu{" "}
            <Link href="/goals" className="text-emerald-400 hover:underline">
              límite diario
            </Link>
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#121826] p-5">
          <p className="text-xs font-medium text-slate-400">
            Alertas de vencimiento
          </p>
          <p
            className={`mt-2 text-2xl font-bold ${
              overdueCount > 0
                ? "text-rose-400"
                : dueSoonCount > 0
                  ? "text-amber-400"
                  : "text-emerald-400"
            }`}
          >
            {overdueCount > 0
              ? `${overdueCount} vencido${overdueCount === 1 ? "" : "s"}`
              : dueSoonCount > 0
                ? `${dueSoonCount} por vencer`
                : "Todo al día"}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Avisos automáticos en la campanita y en{" "}
            <Link href="/reminders" className="text-emerald-400 hover:underline">
              Recordatorios
            </Link>
          </p>
        </div>
      </section>

      {/* Filter pills */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-800 bg-[#121826] p-1">
          {[
            { value: "ALL" as const, label: `Todos (${bills.length})` },
            {
              value: "PENDING" as const,
              label: `Pendientes (${bills.filter((b) => b.isActive && b.isPendingThisMonth).length})`,
            },
            {
              value: "FIXED" as const,
              label: "Tarifa fija",
            },
            {
              value: "VARIABLE" as const,
              label: "Variable (consumo)",
            },
            {
              value: "PAID" as const,
              label: "Al día",
            },
          ].map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => setFilter(tab.value)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                filter === tab.value
                  ? "bg-emerald-500 text-slate-950"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <Link
          href="/goals"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 hover:underline"
        >
          <Target className="h-3.5 w-3.5" />
          Ver Objetivos y Límite Diario →
        </Link>
      </div>

      {/* Bills List */}
      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-800 bg-[#121826] py-16 text-sm text-slate-400">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-400" />
          Cargando tus servicios...
        </div>
      ) : filteredBills.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-700 bg-[#121826]/70 p-10 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
            <Receipt className="h-6 w-6" />
          </div>
          <h3 className="text-base font-semibold text-white">
            No hay servicios en esta vista
          </h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-400">
            Registra Internet, Luz, Agua, Gas domiciliario o alquiler. Finly te
            avisará antes de cada vencimiento y te dejará pagar 1 o varios meses
            juntos con el monto exacto de tu factura.
          </p>
          <button
            type="button"
            onClick={() => {
              setEditingBill(null);
              setFormOpen(true);
            }}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
          >
            <Plus className="h-4 w-4" />
            Agregar primer servicio
          </button>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filteredBills.map((item) => {
            const isOverdue = item.isActive && item.billStatus === "OVERDUE";
            const isSoon = item.isActive && item.billStatus === "DUE_SOON";
            const isPaid = item.isActive && item.billStatus === "PAID_AHEAD";
            const isConfirming = confirmDeleteId === item.id;
            const isBusy = busyId === item.id;

            return (
              <article
                key={item.id}
                className={`flex flex-col justify-between rounded-2xl border bg-[#121826] p-5 transition ${
                  !item.isActive
                    ? "border-slate-800/60 opacity-55"
                    : isOverdue
                      ? "border-rose-500/45"
                      : isSoon
                        ? "border-amber-500/40"
                        : "border-slate-800"
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-base font-bold text-white">
                          {item.name}
                        </h3>
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                            item.billingType === "VARIABLE"
                              ? "bg-amber-500/15 text-amber-300"
                              : "bg-sky-500/15 text-sky-300"
                          }`}
                        >
                          {item.billingType === "VARIABLE" ? (
                            <>
                              <Flame className="h-2.5 w-2.5" />
                              Consumo variable
                            </>
                          ) : (
                            <>
                              <Repeat className="h-2.5 w-2.5" />
                              Tarifa fija
                            </>
                          )}
                        </span>
                        {item.isAutoDebit && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-violet-500/15 px-2 py-0.5 text-[10px] font-bold text-violet-300">
                            <Zap className="h-2.5 w-2.5" />
                            Débito automático
                          </span>
                        )}
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                        {!item.isActive ? (
                          <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-400">
                            Pausado
                          </span>
                        ) : isOverdue ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/15 px-2 py-0.5 text-[11px] font-bold text-rose-300">
                            <AlertTriangle className="h-3 w-3" />
                            {item.unpaidMonthsCount > 1
                              ? `${item.unpaidMonthsCount} meses acumulados (vencido)`
                              : `Vencido hace ${Math.abs(item.daysUntilDue)} d`}
                          </span>
                        ) : isSoon ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                            <CalendarClock className="h-3 w-3" />
                            {item.daysUntilDue === 0
                              ? "Vence hoy"
                              : `Vence en ${item.daysUntilDue} ${item.daysUntilDue === 1 ? "día" : "días"}`}
                          </span>
                        ) : isPaid ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" />
                            Al día este mes
                          </span>
                        ) : (
                          <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                            Pendiente este mes
                          </span>
                        )}

                        <span className="text-slate-400">
                          Próx. vencimiento:{" "}
                          <strong className="text-slate-200">
                            {formatShortDate(item.nextDueDate)}
                          </strong>
                        </span>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <p className="text-lg font-extrabold text-white">
                        {item.billingType === "VARIABLE" ? "~" : ""}
                        {formatMoney(item.amount, item.currency, privacyMode)}
                      </p>
                      <p className="text-[11px] text-slate-400">por mes</p>
                      {item.unpaidMonthsCount > 1 && item.isActive && (
                        <p className="mt-0.5 text-[11px] font-bold text-rose-400">
                          Total est.:{" "}
                          {formatMoney(
                            item.estimatedDueTotal,
                            item.currency,
                            privacyMode,
                          )}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Copyable Service Details (NUS, N° Cuenta, Instancia, ID Usuario, Contraseña) */}
                  {item.serviceDetails && item.serviceDetails.length > 0 && (
                    <div className="mt-3 space-y-1.5 rounded-xl border border-slate-800/80 bg-slate-950/60 p-2.5">
                      {privacyMode && (
                        <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold text-amber-300">
                          <Lock className="h-3 w-3 shrink-0" />
                          Datos de servicio ocultos por Modo Privacidad
                        </div>
                      )}
                      {item.serviceDetails.map((d, idx) => {
                        const fieldKey = `${item.id}-${idx}-${d.label}`;
                        const isSecret = Boolean(d.secret);
                        const isRevealed =
                          !privacyMode && Boolean(revealedKeys[fieldKey]);
                        const masked = privacyMode || (isSecret && !isRevealed);
                        return (
                          <div
                            key={fieldKey}
                            className="flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0 truncate">
                              <span className="text-slate-400">
                                {d.label}:{" "}
                              </span>
                              <span className="font-mono font-semibold text-white">
                                {masked ? "••••••" : d.value}
                              </span>
                            </div>
                            {!privacyMode && (
                              <div className="flex shrink-0 items-center gap-1">
                                {isSecret && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRevealedKeys((prev) => ({
                                        ...prev,
                                        [fieldKey]: !prev[fieldKey],
                                      }))
                                    }
                                    className="rounded p-1 text-slate-400 hover:text-white"
                                    title={isRevealed ? "Ocultar" : "Mostrar"}
                                  >
                                    {isRevealed ? (
                                      <EyeOff className="h-3.5 w-3.5" />
                                    ) : (
                                      <Eye className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCopyField(fieldKey, d.value)
                                  }
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-slate-200 transition hover:border-emerald-500/60 hover:text-white"
                                >
                                  {copiedKey === fieldKey ? (
                                    <>
                                      <Check className="h-3 w-3 text-emerald-400" />
                                      Copiado
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="h-3 w-3" />
                                      Copiar
                                    </>
                                  )}
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {(item.lastPaidAt || item.notes || item.accountId) && (
                    <div className="mt-3 space-y-1 rounded-xl border border-slate-800/80 bg-slate-950/60 px-3 py-2 text-[11px] text-slate-400">
                      {item.accountId && (
                        <p>
                          {item.isAutoDebit
                            ? "Cargo automático en: "
                            : "Cuenta habitual: "}
                          <strong className="text-slate-200">
                            {accountsRes?.accounts.find(
                              (a) => a.id === item.accountId,
                            )?.name ?? "Cuenta asociada"}
                          </strong>
                        </p>
                      )}
                      {item.lastPaidAt && (
                        <p>
                          Último pago:{" "}
                          <strong className="text-slate-200">
                            {formatMoney(
                              item.lastPaidAmount ?? item.amount,
                              item.currency,
                              privacyMode,
                            )}
                          </strong>{" "}
                          el {formatDateTime(item.lastPaidAt)}
                        </p>
                      )}
                      {item.notes && <p>Nota: {item.notes}</p>}
                    </div>
                  )}
                </div>

                {/* Actions */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!item.isActive}
                      onClick={() => setPayingBill(item)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-45"
                    >
                      <CreditCard className="h-3.5 w-3.5" />
                      Registrar pago
                    </button>
                    {item.paymentUrl && (
                      <a
                        href={item.paymentUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs font-semibold text-sky-300 transition hover:bg-sky-500/20"
                        title="Abrir portal de pago en línea"
                      >
                        Pagar en línea
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>

                  {isConfirming ? (
                    <div className="flex items-center gap-1.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded border border-slate-700 px-2 py-1 text-slate-300"
                      >
                        No
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDelete(item)}
                        className="rounded bg-rose-500 px-2.5 py-1 font-semibold text-white"
                      >
                        Borrar
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-[11px] text-slate-300">
                        <input
                          type="checkbox"
                          checked={item.isActive}
                          disabled={isBusy}
                          onChange={() => handleToggleActive(item)}
                          className="h-3.5 w-3.5 accent-emerald-500"
                        />
                        Activo
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingBill(item);
                          setFormOpen(true);
                        }}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                        title="Editar servicio"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(item.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                        title="Eliminar servicio"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <RecurringExpenseModal
        open={formOpen}
        expenseToEdit={editingBill}
        accounts={accountsRes?.accounts ?? []}
        defaultCurrency={currency}
        onClose={() => setFormOpen(false)}
        onSaved={(msg) => {
          showToast(msg);
          loadData();
          refreshShellStats();
        }}
      />

      <PayBillModal
        bill={payingBill}
        accounts={accountsRes?.accounts ?? []}
        onClose={() => setPayingBill(null)}
        onPaid={(msg) => {
          showToast(msg);
          loadData();
          refreshShellStats();
        }}
      />
    </div>
  );
}
