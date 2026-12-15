"use client";

import Link from "next/link";
import { AlertTriangle, CheckCircle2, Flame, SlidersHorizontal } from "lucide-react";
import { formatMoney } from "@/lib/format";
import type { CategoryItem, Currency } from "@/types/finance";
import { CategoryIcon } from "./CategoryIcon";

interface CategoryBudgetsCardProps {
  categories: CategoryItem[];
  currency?: Currency;
  privacyMode?: boolean;
  onEditCategory?: (cat: CategoryItem) => void;
  showManageLink?: boolean;
  compact?: boolean;
}

export function CategoryBudgetsCard({
  categories,
  currency,
  privacyMode = false,
  onEditCategory,
  showManageLink = false,
  compact = false,
}: CategoryBudgetsCardProps) {
  const budgeted = categories
    .filter(
      (c) =>
        c.type === "EXPENSE" &&
        c.monthlyBudget !== null &&
        c.monthlyBudget > 0 &&
        (!currency || c.budgetCurrency === currency),
    )
    .sort((a, b) => (b.budgetUsagePercent ?? 0) - (a.budgetUsagePercent ?? 0));

  if (budgeted.length === 0) return null;

  const exceeded = budgeted.filter((c) => c.budgetStatus === "EXCEEDED");
  const warnings = budgeted.filter((c) => c.budgetStatus === "WARNING");

  const displayCurrency = currency || budgeted[0].budgetCurrency;
  const totalBudget = budgeted.reduce((s, c) => s + (c.monthlyBudget ?? 0), 0);
  const totalSpent = budgeted.reduce((s, c) => s + c.spentThisMonth, 0);
  const overallPct =
    totalBudget > 0 ? Math.round((totalSpent / totalBudget) * 100) : 0;

  if (compact) {
    // Only show alert banner in compact mode if at least one category >= 80%
    const alerts = [...exceeded, ...warnings];
    if (alerts.length === 0) return null;

    return (
      <div
        className={`rounded-xl border px-4 py-3 ${
          exceeded.length > 0
            ? "border-rose-500/40 bg-rose-500/10"
            : "border-amber-500/40 bg-amber-500/10"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold">
            {exceeded.length > 0 ? (
              <Flame className="h-4 w-4 shrink-0 text-rose-400" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            )}
            <span
              className={
                exceeded.length > 0 ? "text-rose-200" : "text-amber-200"
              }
            >
              {exceeded.length > 0
                ? `${exceeded.length} ${exceeded.length === 1 ? "categoría superó" : "categorías superaron"} su presupuesto mensual`
                : `${warnings.length} ${warnings.length === 1 ? "categoría supera" : "categorías superan"} el 80% del presupuesto mensual`}
            </span>
          </div>
          <Link
            href="/categories"
            className="text-xs font-semibold text-emerald-400 hover:underline"
          >
            Ver presupuestos →
          </Link>
        </div>

        <div className="mt-2 flex flex-wrap gap-2">
          {alerts.slice(0, 4).map((cat) => {
            const isOver = cat.budgetStatus === "EXCEEDED";
            return (
              <span
                key={cat.id}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                  isOver
                    ? "border-rose-500/35 bg-rose-500/15 text-rose-200"
                    : "border-amber-500/35 bg-amber-500/15 text-amber-200"
                }`}
              >
                <span style={{ color: cat.color }}>
                  <CategoryIcon icon={cat.icon} className="h-3 w-3" />
                </span>
                <strong>{cat.name}:</strong>{" "}
                {formatMoney(cat.spentThisMonth, cat.budgetCurrency, privacyMode)}{" "}
                / {formatMoney(cat.monthlyBudget ?? 0, cat.budgetCurrency, privacyMode)}{" "}
                ({Math.round(cat.budgetUsagePercent ?? 0)}%)
              </span>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <section className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-white">
              Presupuestos mensuales por categoría
            </h2>
            {exceeded.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-rose-300">
                <Flame className="h-3 w-3" />
                {exceeded.length} excedido{exceeded.length === 1 ? "" : "s"}
              </span>
            )}
            {warnings.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                <AlertTriangle className="h-3 w-3" />
                {warnings.length} en alerta (+80%)
              </span>
            )}
            {exceeded.length === 0 && warnings.length === 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                <CheckCircle2 className="h-3 w-3" />
                Bajo control
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            Gastado este mes:{" "}
            <strong className="text-white">
              {formatMoney(totalSpent, displayCurrency, privacyMode)}
            </strong>{" "}
            de{" "}
            <strong className="text-slate-200">
              {formatMoney(totalBudget, displayCurrency, privacyMode)}
            </strong>{" "}
            presupuestados ({overallPct}%).
          </p>
        </div>

        {showManageLink && (
          <Link
            href="/categories"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 hover:underline"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Ajustar topes
          </Link>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {budgeted.map((cat) => {
          const limit = cat.monthlyBudget ?? 0;
          const pct = cat.budgetUsagePercent ?? 0;
          const barWidth = Math.min(100, Math.max(0, pct));
          const isOver = cat.budgetStatus === "EXCEEDED";
          const isWarn = cat.budgetStatus === "WARNING";

          const barColorClass = isOver
            ? "bg-rose-500"
            : isWarn
              ? "bg-amber-400"
              : "bg-emerald-500";
          const borderClass = isOver
            ? "border-rose-500/40"
            : isWarn
              ? "border-amber-500/35"
              : "border-slate-800/90";
          const badgeClass = isOver
            ? "bg-rose-500/15 text-rose-300"
            : isWarn
              ? "bg-amber-500/15 text-amber-300"
              : "bg-emerald-500/15 text-emerald-300";

          return (
            <div
              key={cat.id}
              onClick={() => onEditCategory?.(cat)}
              role={onEditCategory ? "button" : undefined}
              tabIndex={onEditCategory ? 0 : undefined}
              onKeyDown={(e) => {
                if (onEditCategory && (e.key === "Enter" || e.key === " ")) {
                  e.preventDefault();
                  onEditCategory(cat);
                }
              }}
              className={`rounded-xl border ${borderClass} bg-slate-950/60 p-3.5 transition ${
                onEditCategory
                  ? "cursor-pointer hover:border-emerald-500/50"
                  : ""
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <div
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                    style={{
                      backgroundColor: `${cat.color}22`,
                      color: cat.color,
                    }}
                  >
                    <CategoryIcon icon={cat.icon} className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white">
                      {cat.name}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Tope: {formatMoney(limit, cat.budgetCurrency, privacyMode)}
                    </p>
                  </div>
                </div>

                <span
                  className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-bold ${badgeClass}`}
                >
                  {Math.round(pct)}%
                </span>
              </div>

              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${barColorClass}`}
                  style={{ width: `${barWidth}%` }}
                />
              </div>

              <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                <span className="font-medium text-slate-300">
                  Gastado:{" "}
                  {formatMoney(cat.spentThisMonth, cat.budgetCurrency, privacyMode)}
                </span>
                {isOver ? (
                  <span className="font-semibold text-rose-400">
                    Excedido por{" "}
                    {formatMoney(
                      Math.abs(cat.remainingBudget ?? 0),
                      cat.budgetCurrency,
                      privacyMode,
                    )}
                  </span>
                ) : (
                  <span
                    className={
                      isWarn
                        ? "font-semibold text-amber-300"
                        : "text-emerald-400"
                    }
                  >
                    Quedan{" "}
                    {formatMoney(
                      Math.max(0, cat.remainingBudget ?? 0),
                      cat.budgetCurrency,
                      privacyMode,
                    )}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
