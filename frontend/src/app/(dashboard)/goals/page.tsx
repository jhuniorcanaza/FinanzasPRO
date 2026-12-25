"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDownLeft,
  CalendarClock,
  CheckCircle2,
  Flame,
  Info,
  Lightbulb,
  Loader2,
  Pause,
  Pencil,
  Play,
  Plus,
  Receipt,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Target,
  Trash2,
  Trophy,
} from "lucide-react";
import { GoalFormModal } from "@/components/goals/GoalFormModal";
import { GoalIcon } from "@/components/goals/GoalIcon";
import { GoalMovementModal } from "@/components/goals/GoalMovementModal";
import { CategoryIcon } from "@/components/transactions/CategoryIcon";
import { useUserProfile } from "@/components/UserProfileContext";
import { apiFetch, getCachedApi } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import type {
  AccountsResponse,
  Currency,
  GoalItem,
  GoalsOverviewResponse,
} from "@/types/finance";

const TRAFFIC_LIGHT = {
  GREEN: {
    border: "border-emerald-500/40",
    bg: "bg-emerald-500/10",
    badge: "bg-emerald-500/20 text-emerald-300",
    bar: "bg-emerald-500",
    title: "Vas excelente hoy",
    icon: ShieldCheck,
  },
  YELLOW: {
    border: "border-amber-500/40",
    bg: "bg-amber-500/10",
    badge: "bg-amber-500/20 text-amber-300",
    bar: "bg-amber-400",
    title: "Cuidado, estás cerca de tu límite diario",
    icon: AlertTriangle,
  },
  RED: {
    border: "border-rose-500/45",
    bg: "bg-rose-500/10",
    badge: "bg-rose-500/20 text-rose-300",
    bar: "bg-rose-500",
    title: "Superaste tu límite de gasto hoy",
    icon: Flame,
  },
};

export default function GoalsPage() {
  const { profile, privacyMode, refreshProfile, refreshShellStats } =
    useUserProfile();
  const [currency, setCurrency] = useState<Currency>("BOB");
  const [overview, setOverview] = useState<GoalsOverviewResponse | null>(() =>
    getCachedApi<GoalsOverviewResponse>("/goals?currency=BOB"),
  );
  const [accountsRes, setAccountsRes] = useState<AccountsResponse | null>(() =>
    getCachedApi<AccountsResponse>("/accounts"),
  );
  const [loading, setLoading] = useState(
    () => !getCachedApi<GoalsOverviewResponse>("/goals?currency=BOB"),
  );
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Modals
  const [goalFormOpen, setGoalFormOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<GoalItem | null>(null);
  const [movementGoal, setMovementGoal] = useState<GoalItem | null>(null);
  const [movementMode, setMovementMode] = useState<
    "contribute" | "withdraw" | "spend"
  >("contribute");
  const [showFormulaInfo, setShowFormulaInfo] = useState(false);

  // Protected reserve quick editor (#11)
  const [editingReserve, setEditingReserve] = useState(false);
  const [reserveInput, setReserveInput] = useState("0");
  const [savingReserve, setSavingReserve] = useState(false);

  // Confirmations
  const [confirmDeleteGoalId, setConfirmDeleteGoalId] = useState<string | null>(
    null,
  );
  const [confirmUnspendGoalId, setConfirmUnspendGoalId] = useState<
    string | null
  >(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((current) => (current === message ? null : current));
    }, 4500);
  }, []);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [goalsData, accs] = await Promise.all([
        apiFetch<GoalsOverviewResponse>(`/goals?currency=${currency}`),
        apiFetch<AccountsResponse>("/accounts"),
      ]);
      setOverview(goalsData);
      setAccountsRes(accs);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudieron cargar tus objetivos.",
      );
    } finally {
      setLoading(false);
    }
  }, [currency]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleTogglePause(goal: GoalItem) {
    setBusyId(goal.id);
    try {
      const nextStatus = goal.status === "PAUSED" ? "ACTIVE" : "PAUSED";
      await apiFetch(`/goals/${goal.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      showToast(
        nextStatus === "PAUSED"
          ? `Objetivo "${goal.name}" pausado.`
          : `Objetivo "${goal.name}" reactivado.`,
      );
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo actualizar el estado.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteGoal(goal: GoalItem, returnToOrigin = false) {
    setBusyId(goal.id);
    setError(null);
    try {
      const res = await apiFetch<{
        deleted: boolean;
        returnedTotal?: number;
      }>(
        `/goals/${goal.id}${returnToOrigin ? "?returnToOrigin=true" : ""}`,
        { method: "DELETE" },
      );
      setConfirmDeleteGoalId(null);
      showToast(
        returnToOrigin && res.returnedTotal && res.returnedTotal > 0
          ? `Objetivo "${goal.name}" eliminado y ${formatMoney(res.returnedTotal, goal.currency)} devueltos a su(s) cuenta(s) de origen.`
          : `Objetivo "${goal.name}" eliminado.`,
      );
      await Promise.all([loadData(), refreshShellStats()]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo eliminar el objetivo.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleUnspendGoal(goal: GoalItem) {
    setBusyId(goal.id);
    setError(null);
    try {
      const res = await apiFetch<{
        restoredAmount: number;
        reversedNote?: string | null;
      }>(`/goals/${goal.id}/unspend`, { method: "POST" });
      setConfirmUnspendGoalId(null);
      showToast(
        `Compra de "${goal.name}" deshecha: ${formatMoney(res.restoredAmount, goal.currency)} restaurados al objetivo.${res.reversedNote ? ` ${res.reversedNote}` : ""}`,
      );
      await Promise.all([loadData(), refreshShellStats()]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo deshacer la compra del objetivo.",
      );
    } finally {
      setBusyId(null);
    }
  }

  const hasUsd = useMemo(
    () =>
      (accountsRes?.accounts.some((a) => !a.isArchived && a.currency === "USD") ??
        false) ||
      currency === "USD",
    [accountsRes, currency],
  );

  async function handleSaveReserve(nextVal?: number) {
    const parsed =
      nextVal !== undefined ? nextVal : Number(reserveInput.replace(",", "."));
    if (!Number.isFinite(parsed) || parsed < 0) {
      setError("Ingresa un monto válido (0 o mayor) para tu reserva intocable.");
      return;
    }
    setSavingReserve(true);
    setError(null);
    try {
      const clean = Number(parsed.toFixed(2));
      await apiFetch("/auth/preferences", {
        method: "PATCH",
        body: JSON.stringify({ protectedReserve: clean }),
      });
      setEditingReserve(false);
      showToast(
        clean > 0
          ? `Reserva intocable actualizada a ${formatMoney(clean, currency)}. Tu límite diario ya protege ese ahorro.`
          : "Reserva intocable desactivada (0,00).",
      );
      await Promise.all([loadData(), refreshProfile()]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo guardar tu reserva intocable.",
      );
    } finally {
      setSavingReserve(false);
    }
  }

  const budget = overview?.dailyBudget;
  const light = TRAFFIC_LIGHT[budget?.status ?? "GREEN"];
  const LightIcon = light.icon;
  const dailyUsagePct =
    budget && budget.dailySpendingLimit > 0
      ? Math.min(
          100,
          Math.round((budget.spentToday / budget.dailySpendingLimit) * 100),
        )
      : budget && budget.spentToday > 0
        ? 100
        : 0;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Objetivos y Límite de Gasto Diario
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Define tus metas de ahorro y descubre exactamente cuánto puedes
            gastar hoy sin descuidar tus objetivos ni tus servicios del mes.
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

          <Link
            href="/bills"
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm font-medium text-slate-200 hover:border-slate-500 hover:text-white"
          >
            <Receipt className="h-4 w-4 shrink-0 text-amber-400" />
            Servicios y Pagos
          </Link>

          <button
            type="button"
            onClick={() => {
              setEditingGoal(null);
              setGoalFormOpen(true);
            }}
            className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
          >
            <Plus className="h-4 w-4 shrink-0" />
            Nuevo objetivo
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

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-800 bg-[#121826] py-16 text-sm text-slate-400">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-400" />
          Calculando tu plan de ahorro y límite diario...
        </div>
      ) : (
        <>
          {/* HERO: Daily Spending Limit Traffic Light */}
          {budget && (
            <section
              className={`rounded-2xl border p-6 ${light.border} ${light.bg}`}
            >
              <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${light.badge}`}
                  >
                    <LightIcon className="h-3.5 w-3.5" />
                    {light.title}
                  </span>
                  <h2 className="text-sm font-medium text-slate-300">
                    Tu límite seguro de gasto personal para hoy:
                  </h2>
                  <p className="text-4xl font-extrabold tracking-tight text-white">
                    {formatMoney(budget.dailySpendingLimit, currency, privacyMode)}
                  </p>
                  <p className="text-xs text-slate-300">
                    Gastaste hoy:{" "}
                    <span className="font-semibold text-white">
                      {formatMoney(budget.spentToday, currency, privacyMode)}
                    </span>{" "}
                    ·{" "}
                    {budget.remainingToday >= 0 ? (
                      <span className="font-semibold text-emerald-300">
                        Te quedan{" "}
                        {formatMoney(budget.remainingToday, currency, privacyMode)}{" "}
                        para hoy
                      </span>
                    ) : (
                      <span className="font-semibold text-rose-300">
                        Te pasaste por{" "}
                        {formatMoney(
                          Math.abs(budget.remainingToday),
                          currency,
                          privacyMode,
                        )}{" "}
                        hoy
                      </span>
                    )}
                  </p>
                </div>

                <div className="w-full max-w-md space-y-3">
                  <div>
                    <div className="mb-1 flex justify-between text-xs text-slate-300">
                      <span>Consumo de hoy</span>
                      <span className="font-semibold">{dailyUsagePct}%</span>
                    </div>
                    <div className="h-3 w-full overflow-hidden rounded-full bg-slate-950/80">
                      <div
                        className={`h-full rounded-full transition-all ${light.bar}`}
                        style={{ width: `${dailyUsagePct}%` }}
                      />
                    </div>
                  </div>

                  {/* Transparent formula breakdown */}
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl bg-slate-950/65 p-2.5">
                      <p className="text-[10px] text-slate-400">
                        Liquidez al iniciar hoy
                      </p>
                      <p className="font-bold text-white">
                        {formatMoney(
                          budget.personalLiquidityAtStartOfDay ??
                            budget.personalLiquidity + budget.spentToday,
                          currency,
                          privacyMode,
                        )}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-950/65 p-2.5">
                      <div className="flex items-center justify-between gap-1">
                        <p className="text-[10px] text-slate-400">
                          Reserva intocable
                        </p>
                        {(profile?.defaultCurrency ?? "BOB") === currency && (
                          <button
                            type="button"
                            onClick={() => {
                              setReserveInput(
                                String(budget.protectedReserve ?? 0),
                              );
                              setEditingReserve((v) => !v);
                            }}
                            className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-400 hover:underline"
                          >
                            <SlidersHorizontal className="h-2.5 w-2.5" />
                            {(budget.protectedReserve ?? 0) > 0
                              ? "Editar"
                              : "Definir"}
                          </button>
                        )}
                      </div>
                      <p className="font-bold text-violet-300">
                        {(budget.protectedReserve ?? 0) > 0 ? "-" : ""}
                        {formatMoney(
                          budget.protectedReserve ?? 0,
                          currency,
                          privacyMode,
                        )}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-950/65 p-2.5">
                      <p className="text-[10px] text-slate-400">
                        Servicios pendientes
                      </p>
                      <p className="font-bold text-amber-300">
                        {budget.fixedExpensesRemaining > 0 ? "-" : ""}
                        {formatMoney(
                          budget.fixedExpensesRemaining,
                          currency,
                          privacyMode,
                        )}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-950/65 p-2.5">
                      <p className="text-[10px] text-slate-400">
                        Cuota metas ({budget.daysRemainingInMonth}d)
                      </p>
                      <p className="font-bold text-sky-300">
                        {budget.goalsRequiredRemainingInMonth > 0 ? "-" : ""}
                        {formatMoney(
                          budget.goalsRequiredRemainingInMonth,
                          currency,
                          privacyMode,
                        )}
                      </p>
                    </div>
                  </div>

                  {editingReserve && (
                    <div className="space-y-2 rounded-xl border border-violet-500/35 bg-slate-950/85 p-3 text-xs">
                      <p className="font-semibold text-white">
                        Fondo intocable / Reserva que NO quieres gastar este mes
                      </p>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={reserveInput}
                          onChange={(e) => setReserveInput(e.target.value)}
                          placeholder="Ej. 3000"
                          className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm font-bold text-white outline-none focus:border-emerald-500"
                        />
                        <button
                          type="button"
                          disabled={savingReserve}
                          onClick={() => handleSaveReserve()}
                          className="shrink-0 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                        >
                          {savingReserve ? "..." : "Guardar"}
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          { label: "Sin reserva (0)", val: 0 },
                          {
                            label: "Proteger 50%",
                            val: Math.round(
                              (budget.personalLiquidityAtStartOfDay ??
                                budget.personalLiquidity) * 0.5,
                            ),
                          },
                          {
                            label: "Proteger 70%",
                            val: Math.round(
                              (budget.personalLiquidityAtStartOfDay ??
                                budget.personalLiquidity) * 0.7,
                            ),
                          },
                        ].map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            disabled={savingReserve}
                            onClick={() => handleSaveReserve(preset.val)}
                            className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-medium text-slate-300 hover:border-emerald-500/60 hover:text-white"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {!editingReserve &&
                    (profile?.defaultCurrency ?? "BOB") === currency &&
                    (budget.protectedReserve ?? 0) === 0 &&
                    budget.personalLiquidity >= 1000 && (
                      <p className="rounded-lg border border-violet-500/25 bg-violet-500/10 px-2.5 py-1.5 text-[11px] text-violet-200">
                        💡 <strong>Consejo:</strong> Define una{" "}
                        <button
                          type="button"
                          onClick={() => {
                            setReserveInput(
                              String(
                                Math.round(budget.personalLiquidity * 0.6),
                              ),
                            );
                            setEditingReserve(true);
                          }}
                          className="font-bold underline hover:text-white"
                        >
                          Reserva intocable
                        </button>{" "}
                        para proteger tus ahorros del banco y obtener un límite
                        diario realista.
                      </p>
                    )}

                  <button
                    type="button"
                    onClick={() => setShowFormulaInfo((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 underline decoration-dotted hover:text-white"
                  >
                    <Info className="h-3.5 w-3.5 text-emerald-400" />
                    {showFormulaInfo
                      ? "Ocultar cómo se calcula"
                      : "¿Cómo se calcula este límite diario?"}
                  </button>
                </div>
              </div>

              {showFormulaInfo && (
                <div className="mt-4 rounded-xl border border-slate-800/80 bg-slate-950/75 p-4 text-xs leading-relaxed text-slate-300">
                  <p className="font-bold text-white">
                    Fórmula exacta de tu límite de hoy:
                  </p>
                  <p className="mt-1">
                    <strong>1.</strong> Tomamos tu liquidez personal{" "}
                    <strong>al iniciar el día</strong> (saldo actual{" "}
                    {formatMoney(budget.personalLiquidity, currency, privacyMode)} +
                    gastado hoy{" "}
                    {formatMoney(budget.spentToday, currency, privacyMode)}, sin
                    tarjetas ni <em>Capital de Negocio</em>):{" "}
                    <strong className="text-white">
                      {formatMoney(
                        budget.personalLiquidityAtStartOfDay ??
                          budget.personalLiquidity + budget.spentToday,
                        currency,
                        privacyMode,
                      )}
                    </strong>
                    .
                  </p>
                  <p className="mt-1">
                    <strong>2.</strong> Restamos tu{" "}
                    <strong>reserva intocable</strong> (
                    <span className="text-violet-300">
                      {(budget.protectedReserve ?? 0) > 0 ? "-" : ""}
                      {formatMoney(
                        budget.protectedReserve ?? 0,
                        currency,
                        privacyMode,
                      )}
                    </span>
                    ), tus <strong>servicios pendientes</strong> (
                    <span className="text-amber-300">
                      {budget.fixedExpensesRemaining > 0 ? "-" : ""}
                      {formatMoney(
                        budget.fixedExpensesRemaining,
                        currency,
                        privacyMode,
                      )}
                    </span>
                    ) y la cuota de tus <strong>objetivos activos</strong> este
                    mes (
                    <span className="text-sky-300">
                      {budget.goalsRequiredRemainingInMonth > 0 ? "-" : ""}
                      {formatMoney(
                        budget.goalsRequiredRemainingInMonth,
                        currency,
                        privacyMode,
                      )}
                    </span>
                    ) → te quedan{" "}
                    <strong className="text-emerald-300">
                      {formatMoney(
                        budget.spendableThisMonth,
                        currency,
                        privacyMode,
                      )}
                    </strong>{" "}
                    libres para gastar.
                  </p>
                  <p className="mt-1">
                    <strong>3.</strong> Dividimos eso entre los{" "}
                    <strong>
                      {budget.daysRemainingInMonth}{" "}
                      {budget.daysRemainingInMonth === 1 ? "día" : "días"}
                    </strong>{" "}
                    que quedan del mes (incluyendo hoy) ={" "}
                    <strong className="text-white">
                      {formatMoney(
                        budget.dailySpendingLimit,
                        currency,
                        privacyMode,
                      )}{" "}
                      / día
                    </strong>
                    . Semáforo: verde ≤ 75%, ámbar 76–100%, rojo si te pasas.
                  </p>
                </div>
              )}
            </section>
          )}

          {/* Savings Suggestions ("¿En qué puedes ahorrar?") */}
          {overview && overview.savingSuggestions.length > 0 && (
            <section className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
              <div className="mb-3 flex items-center gap-2">
                <Lightbulb className="h-4 w-4 text-amber-400" />
                <h2 className="text-sm font-semibold text-white">
                  ¿En qué puedes ahorrar para llegar antes a tus metas?
                </h2>
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                {overview.savingSuggestions.map((sug) => (
                  <div
                    key={sug.categoryName}
                    className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2 text-xs font-semibold text-white">
                        <span style={{ color: sug.color }}>
                          <CategoryIcon icon={sug.icon} className="h-4 w-4" />
                        </span>
                        {sug.categoryName}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        30 días:{" "}
                        {formatMoney(sug.spentLast30Days, currency, privacyMode)}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-slate-300">
                      Reduciendo un <span className="font-bold text-white">20%</span>{" "}
                      ahorras{" "}
                      <span className="font-bold text-emerald-400">
                        +
                        {formatMoney(
                          sug.potentialMonthlySavings,
                          currency,
                          privacyMode,
                        )}
                        /mes
                      </span>
                      {sug.daysFasterForPrimaryGoal > 0 &&
                      budget?.primaryGoalName
                        ? ` (${sug.daysFasterForPrimaryGoal} días antes para "${budget.primaryGoalName}")`
                        : "."}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Goals Grid */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-white">
                Tus objetivos de ahorro ({overview?.goals.length ?? 0})
              </h2>
              {budget && budget.totalSavedInGoals > 0 && (
                <span className="text-xs font-medium text-emerald-400">
                  Total ahorrado en metas:{" "}
                  {formatMoney(budget.totalSavedInGoals, currency, privacyMode)}
                </span>
              )}
            </div>

            {!overview || overview.goals.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-700 bg-[#121826]/70 p-10 text-center">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                  <Target className="h-6 w-6" />
                </div>
                <h3 className="text-base font-semibold text-white">
                  Aún no definiste ningún objetivo
                </h3>
                <p className="mx-auto mt-1 max-w-md text-sm text-slate-400">
                  Crea una meta (por ejemplo, comprar un{" "}
                  <span className="text-slate-200">celular gama alta</span>) y el
                  sistema calculará automáticamente cuánto ahorrar al día, semana
                  y mes, ajustando tu límite de gasto diario.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setEditingGoal(null);
                    setGoalFormOpen(true);
                  }}
                  className="mt-5 inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
                >
                  <Plus className="h-4 w-4" />
                  Crear mi primer objetivo
                </button>
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {overview.goals.map((goal) => {
                  const isPurchased = Boolean(
                    goal.isPurchased || goal.purchasedAt,
                  );
                  const isCompleted =
                    isPurchased ||
                    (goal.status === "COMPLETED" && goal.remainingAmount <= 0);
                  const isPaused = goal.status === "PAUSED";
                  const confirming = confirmDeleteGoalId === goal.id;
                  const confirmingUnspend = confirmUnspendGoalId === goal.id;
                  const isBusy = busyId === goal.id;
                  const sourceBreakdown = goal.sourceBreakdown ?? [];
                  const hasAccountSavings =
                    !isPurchased &&
                    goal.currentAmount > 0 &&
                    sourceBreakdown.length > 0;

                  return (
                    <article
                      key={goal.id}
                      className={`rounded-2xl border bg-[#121826] p-5 transition ${
                        isCompleted
                          ? "border-emerald-500/40"
                          : isPaused
                            ? "border-slate-800/70 opacity-75"
                            : "border-slate-800 hover:border-slate-700"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
                            style={{
                              backgroundColor: `${goal.color}22`,
                              color: goal.color,
                            }}
                          >
                            <GoalIcon icon={goal.icon} className="h-5 w-5" />
                          </div>
                          <div>
                            <h3 className="text-base font-bold text-white">
                              {goal.name}
                            </h3>
                            <p className="flex items-center gap-1 text-xs text-slate-400">
                              <CalendarClock className="h-3.5 w-3.5" />
                              Meta:{" "}
                              {new Date(goal.targetDate).toLocaleDateString(
                                "es-BO",
                                {
                                  day: "2-digit",
                                  month: "short",
                                  year: "numeric",
                                },
                              )}
                              {!isCompleted &&
                                (goal.isOverdue
                                  ? " · Fecha vencida"
                                  : goal.daysRemaining === 0
                                    ? " · Vence hoy"
                                    : goal.daysRemaining === 1
                                      ? " · Falta 1 día"
                                      : ` · Faltan ${goal.daysRemaining} días`)}
                            </p>
                          </div>
                        </div>

                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            isCompleted
                              ? "bg-emerald-500/20 text-emerald-300"
                              : isPaused
                                ? "bg-slate-700 text-slate-300"
                                : "bg-sky-500/15 text-sky-300"
                          }`}
                        >
                          {isPurchased && <Trophy className="h-3 w-3" />}
                          {isPurchased
                            ? "Lograda y comprada"
                            : isCompleted
                              ? "¡Meta cumplida!"
                              : isPaused
                                ? "Pausado"
                                : `${goal.progressPercent}%`}
                        </span>
                      </div>

                      {/* Progress bar */}
                      <div className="mt-4 space-y-1.5">
                        <div className="flex items-baseline justify-between text-xs">
                          <span className="font-bold text-white">
                            {isPurchased
                              ? `Comprada por ${formatMoney(goal.spentAmount ?? goal.targetAmount, goal.currency, privacyMode)}`
                              : formatMoney(
                                  goal.currentAmount,
                                  goal.currency,
                                  privacyMode,
                                )}
                          </span>
                          <span className="text-slate-400">
                            {isPurchased && goal.purchasedAt
                              ? new Date(goal.purchasedAt).toLocaleDateString(
                                  "es-BO",
                                  {
                                    day: "2-digit",
                                    month: "short",
                                    year: "numeric",
                                  },
                                )
                              : `de ${formatMoney(goal.targetAmount, goal.currency, privacyMode)}`}
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-900">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${goal.progressPercent}%`,
                              backgroundColor: isCompleted
                                ? "#10b981"
                                : goal.color,
                            }}
                          />
                        </div>
                        {!isCompleted && (
                          <p className="text-[11px] text-slate-400">
                            Te faltan{" "}
                            <span className="font-semibold text-slate-200">
                              {formatMoney(
                                goal.remainingAmount,
                                goal.currency,
                                privacyMode,
                              )}
                            </span>
                          </p>
                        )}
                        {hasAccountSavings && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <span className="text-[10px] font-medium text-slate-400">
                              Apartado de:
                            </span>
                            {sourceBreakdown.map((src) => (
                              <span
                                key={src.accountId}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-slate-950/70 px-2 py-0.5 text-[10px] font-semibold text-slate-200"
                              >
                                <span
                                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                                  style={{ backgroundColor: src.color }}
                                />
                                {src.accountName}:{" "}
                                {formatMoney(
                                  src.amount,
                                  goal.currency,
                                  privacyMode,
                                )}
                              </span>
                            ))}
                            {(goal.externalSavedAmount ?? 0) > 0 && (
                              <span className="inline-flex items-center rounded-md border border-slate-800 bg-slate-950/70 px-2 py-0.5 text-[10px] font-medium text-slate-300">
                                Externo:{" "}
                                {formatMoney(
                                  goal.externalSavedAmount ?? 0,
                                  goal.currency,
                                  privacyMode,
                                )}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Required savings per Day / Week / Month */}
                      {!isCompleted && (
                        <div className="mt-4 grid grid-cols-1 gap-2 rounded-xl border border-slate-800/80 bg-slate-950/60 p-3 text-center text-xs sm:grid-cols-3 sm:p-2.5">
                          <div className="flex items-center justify-between sm:block">
                            <p className="text-[11px] text-slate-400 sm:text-[10px]">
                              Ahorrar / día
                            </p>
                            <p className="font-bold text-white tabular-nums sm:mt-0.5">
                              {formatMoney(
                                goal.requiredPerDay,
                                goal.currency,
                                privacyMode,
                              )}
                            </p>
                          </div>
                          <div className="flex items-center justify-between sm:block">
                            <p className="text-[11px] text-slate-400 sm:text-[10px]">
                              Ahorrar / sem
                            </p>
                            <p className="font-bold text-white tabular-nums sm:mt-0.5">
                              {formatMoney(
                                goal.requiredPerWeek,
                                goal.currency,
                                privacyMode,
                              )}
                            </p>
                          </div>
                          <div className="flex items-center justify-between sm:block">
                            <p className="text-[11px] text-slate-400 sm:text-[10px]">
                              Ahorrar / mes
                            </p>
                            <p className="font-bold text-emerald-400 tabular-nums sm:mt-0.5">
                              {formatMoney(
                                goal.requiredPerMonth,
                                goal.currency,
                                privacyMode,
                              )}
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Actions */}
                      {confirming ? (
                        <div className="mt-4 flex flex-col gap-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs">
                          <span className="text-rose-200">
                            {hasAccountSavings
                              ? `Tienes ${formatMoney(goal.currentAmount, goal.currency, privacyMode)} apartados en esta meta. ¿Quieres devolver ese ahorro a su(s) cuenta(s) de origen al borrar?`
                              : goal.currentAmount > 0
                                ? `Tienes ${formatMoney(goal.currentAmount, goal.currency, privacyMode)} registrados como ahorro externo. ¿Eliminar este objetivo?`
                                : "¿Eliminar este objetivo?"}
                          </span>
                          <div className="flex flex-wrap justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteGoalId(null)}
                              className="rounded px-2.5 py-1 text-slate-300 hover:bg-slate-800"
                            >
                              Cancelar
                            </button>
                            {hasAccountSavings && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDeleteGoal(goal, true)}
                                className="rounded bg-emerald-500 px-2.5 py-1 font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                              >
                                {isBusy ? "..." : "Borrar y devolver ahorro"}
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDeleteGoal(goal, false)}
                              className="rounded bg-rose-500 px-2.5 py-1 font-semibold text-white hover:bg-rose-400 disabled:opacity-50"
                            >
                              {isBusy
                                ? "..."
                                : hasAccountSavings
                                  ? "Solo borrar"
                                  : "Sí, borrar"}
                            </button>
                          </div>
                        </div>
                      ) : confirmingUnspend ? (
                        <div className="mt-4 flex flex-col gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs sm:flex-row sm:items-center sm:justify-between">
                          <span className="text-amber-200">
                            ¿Deshacer la compra? Se restaurará tu ahorro al
                            objetivo y se revertirá cualquier vuelto o
                            diferencia en tu cuenta.
                          </span>
                          <div className="flex shrink-0 gap-1.5">
                            <button
                              type="button"
                              onClick={() => setConfirmUnspendGoalId(null)}
                              className="rounded px-2 py-1 text-slate-300 hover:bg-slate-800"
                            >
                              No
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleUnspendGoal(goal)}
                              className="rounded bg-amber-400 px-2.5 py-1 font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
                            >
                              {isBusy ? "..." : "Sí, deshacer"}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-slate-800/80 pt-3.5">
                          {!isCompleted && !isPurchased && (
                            <button
                              type="button"
                              onClick={() => {
                                setMovementGoal(goal);
                                setMovementMode("contribute");
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              Aportar
                            </button>
                          )}

                          {!isPurchased && goal.currentAmount > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setMovementGoal(goal);
                                setMovementMode("spend");
                              }}
                              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                                isCompleted
                                  ? "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                                  : "border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                              }`}
                            >
                              <ShoppingBag className="h-3.5 w-3.5" />
                              {isCompleted
                                ? "Usar ahorro / Comprar meta"
                                : "Usar ahorro"}
                            </button>
                          )}

                          {!isPurchased && goal.currentAmount > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setMovementGoal(goal);
                                setMovementMode("withdraw");
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                            >
                              <ArrowDownLeft className="h-3.5 w-3.5" />
                              Retirar a cuenta
                            </button>
                          )}

                          {isPurchased && (
                            <>
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Ahorro disfrutado
                              </span>
                              <button
                                type="button"
                                onClick={() => setConfirmUnspendGoalId(goal.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/20"
                                title="Deshacer compra y devolver ahorro al objetivo"
                              >
                                <RotateCcw className="h-3 w-3" />
                                Deshacer compra
                              </button>
                            </>
                          )}

                          {!isPurchased && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingGoal(goal);
                                setGoalFormOpen(true);
                              }}
                              className="ml-auto rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                              title="Editar objetivo"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          )}

                          {!isCompleted && !isPurchased && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleTogglePause(goal)}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-amber-300"
                              title={isPaused ? "Reanudar" : "Pausar"}
                            >
                              {isPaused ? (
                                <Play className="h-3.5 w-3.5" />
                              ) : (
                                <Pause className="h-3.5 w-3.5" />
                              )}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setConfirmDeleteGoalId(goal.id)}
                            className={`${isPurchased ? "ml-auto" : ""} rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400`}
                            title="Eliminar objetivo"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Clean bridge card to dedicated Servicios y Pagos module */}
          <section className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-[#121826] p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
                <Receipt className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-white">
                  Servicios básicos y pagos mensuales ahora tienen su propio módulo
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Tienes{" "}
                  <strong className="text-amber-300">
                    {formatMoney(
                      budget?.fixedExpensesRemaining ?? 0,
                      currency,
                      privacyMode,
                    )}
                  </strong>{" "}
                  pendientes en servicios activos (fijos y variables como Luz,
                  Agua, Gas e Internet), descontados automáticamente de tu
                  límite diario.
                </p>
              </div>
            </div>
            <Link
              href="/bills"
              className="inline-flex shrink-0 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-xs font-bold text-amber-300 transition hover:bg-amber-500/20"
            >
              Ir a Servicios y Pagos →
            </Link>
          </section>
        </>
      )}

      {/* Modals */}
      <GoalFormModal
        open={goalFormOpen}
        goalToEdit={editingGoal}
        accounts={accountsRes?.accounts ?? []}
        defaultCurrency={currency}
        onClose={() => setGoalFormOpen(false)}
        onSaved={(msg) => {
          showToast(msg);
          loadData();
          refreshShellStats();
        }}
      />

      <GoalMovementModal
        goal={movementGoal}
        mode={movementMode}
        accounts={accountsRes?.accounts ?? []}
        onClose={() => setMovementGoal(null)}
        onSuccess={(msg) => {
          showToast(msg);
          loadData();
          refreshShellStats();
        }}
      />
    </div>
  );
}
