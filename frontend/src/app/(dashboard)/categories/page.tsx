"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Loader2,
  Pencil,
  Plus,
  SlidersHorizontal,
  Target,
} from "lucide-react";
import { CategoriesModal } from "@/components/transactions/CategoriesModal";
import { CategoryBudgetsCard } from "@/components/transactions/CategoryBudgetsCard";
import { CategoryIcon } from "@/components/transactions/CategoryIcon";
import { TransactionFormModal } from "@/components/transactions/TransactionFormModal";
import { useUserProfile } from "@/components/UserProfileContext";
import { apiFetch, getCachedApi } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import type {
  AccountsResponse,
  CategoryItem,
  CategoryType,
} from "@/types/finance";

export default function CategoriesPage() {
  const { profile, privacyMode, refreshShellStats, dataVersion } = useUserProfile();
  const [tab, setTab] = useState<CategoryType>("EXPENSE");
  const [categories, setCategories] = useState<CategoryItem[]>(
    () => getCachedApi<CategoryItem[]>("/categories") ?? [],
  );
  const [accountsRes, setAccountsRes] = useState<AccountsResponse | null>(() =>
    getCachedApi<AccountsResponse>("/accounts"),
  );
  const [loading, setLoading] = useState(
    () => !getCachedApi<CategoryItem[]>("/categories"),
  );
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [manageOpen, setManageOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<CategoryItem | null>(
    null,
  );
  const [quickTxOpen, setQuickTxOpen] = useState(false);
  const [selectedCatId, setSelectedCatId] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 5500);
  }, []);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [cats, accs] = await Promise.all([
        apiFetch<CategoryItem[]>("/categories"),
        apiFetch<AccountsResponse>("/accounts"),
      ]);
      setCategories(cats);
      setAccountsRes(accs);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudieron cargar las categorías.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (dataVersion > 0) void loadData();
  }, [dataVersion, loadData]);

  const filtered = useMemo(
    () => categories.filter((c) => c.type === tab),
    [categories, tab],
  );
  const hasAccounts =
    (accountsRes?.accounts.filter((a) => !a.isArchived).length ?? 0) > 0;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Categorías y Presupuestos
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Toca cualquier categoría para registrar un movimiento rápido, o
            define un tope mensual con alertas automáticas al 80% y 100%.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingCategory(null);
            setManageOpen(true);
          }}
          className="inline-flex w-full shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 sm:w-auto"
        >
          <SlidersHorizontal className="h-4 w-4 shrink-0" />
          Crear / Definir presupuestos
        </button>
      </div>

      {/* Tabs GASTOS | INGRESOS */}
      <div className="grid grid-cols-2 rounded-2xl border border-slate-800 bg-[#121826] p-1.5">
        <button
          type="button"
          onClick={() => setTab("EXPENSE")}
          className={`rounded-xl py-2.5 text-sm font-bold tracking-wide transition ${
            tab === "EXPENSE"
              ? "bg-rose-500 text-white shadow-lg shadow-rose-500/20"
              : "text-slate-400 hover:text-white"
          }`}
        >
          GASTOS ({categories.filter((c) => c.type === "EXPENSE").length})
        </button>
        <button
          type="button"
          onClick={() => setTab("INCOME")}
          className={`rounded-xl py-2.5 text-sm font-bold tracking-wide transition ${
            tab === "INCOME"
              ? "bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/20"
              : "text-slate-400 hover:text-white"
          }`}
        >
          INGRESOS ({categories.filter((c) => c.type === "INCOME").length})
        </button>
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

      {/* Monthly budgets overview on EXPENSE tab */}
      {!loading && tab === "EXPENSE" && (
        <CategoryBudgetsCard
          categories={categories}
          privacyMode={privacyMode}
          onEditCategory={(cat) => {
            setEditingCategory(cat);
            setManageOpen(true);
          }}
        />
      )}

      {loading ? (
        <div className="flex items-center justify-center py-16 text-sm text-slate-400">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-400" />
          Cargando categorías...
        </div>
      ) : (
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-4">
          {filtered.map((cat) => {
            const hasBudget =
              cat.type === "EXPENSE" && cat.monthlyBudget !== null;
            const pct = cat.budgetUsagePercent ?? 0;
            const barWidth = Math.min(100, Math.max(0, pct));
            const barColor =
              cat.budgetStatus === "EXCEEDED"
                ? "bg-rose-500"
                : cat.budgetStatus === "WARNING"
                  ? "bg-amber-400"
                  : "bg-emerald-500";

            return (
              <div
                key={cat.id}
                className={`group relative flex flex-col items-center rounded-2xl border bg-[#121826] p-3 text-center transition hover:-translate-y-0.5 hover:border-slate-600 sm:p-4 ${
                  cat.budgetStatus === "EXCEEDED"
                    ? "border-rose-500/45"
                    : cat.budgetStatus === "WARNING"
                      ? "border-amber-500/40"
                      : "border-slate-800"
                }`}
              >
                {/* Quick edit / budget button */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditingCategory(cat);
                    setManageOpen(true);
                  }}
                  title={
                    cat.type === "EXPENSE"
                      ? "Editar categoría o definir presupuesto mensual"
                      : "Editar categoría"
                  }
                  className="absolute top-2.5 right-2.5 rounded-lg p-1.5 text-slate-400 opacity-80 transition hover:bg-slate-800 hover:text-white sm:opacity-60 sm:group-hover:opacity-100"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (hasAccounts) {
                      setSelectedCatId(cat.id);
                      setQuickTxOpen(true);
                    } else {
                      setEditingCategory(cat);
                      setManageOpen(true);
                    }
                  }}
                  className="flex w-full flex-col items-center pt-1"
                >
                  <div
                    className="preserve-white flex h-14 w-14 items-center justify-center rounded-full text-white shadow-lg transition group-hover:scale-105"
                    style={{
                      backgroundColor: cat.color,
                      boxShadow: `0 8px 24px -6px ${cat.color}66`,
                    }}
                  >
                    <CategoryIcon icon={cat.icon} className="h-6 w-6" />
                  </div>
                  <p className="mt-3 text-sm font-semibold text-white">
                    {cat.name}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {cat.transactionCount}{" "}
                    {cat.transactionCount === 1 ? "registro" : "registros"}
                  </p>

                  {/* Budget bar or prompt */}
                  {cat.type === "EXPENSE" &&
                    (hasBudget ? (
                      <div className="mt-3 w-full space-y-1">
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className={`h-full rounded-full ${barColor}`}
                            style={{ width: `${barWidth}%` }}
                          />
                        </div>
                        <p
                          className={`text-[10px] font-semibold ${
                            cat.budgetStatus === "EXCEEDED"
                              ? "text-rose-400"
                              : cat.budgetStatus === "WARNING"
                                ? "text-amber-300"
                                : "text-emerald-400"
                          }`}
                        >
                          {formatMoney(
                            cat.spentThisMonth,
                            cat.budgetCurrency,
                            privacyMode,
                          )}{" "}
                          /{" "}
                          {formatMoney(
                            cat.monthlyBudget ?? 0,
                            cat.budgetCurrency,
                            privacyMode,
                          )}
                        </p>
                      </div>
                    ) : (
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingCategory(cat);
                          setManageOpen(true);
                        }}
                        className="mt-3 inline-flex items-center gap-1 rounded-full border border-slate-800 bg-slate-950/60 px-2.5 py-0.5 text-[10px] font-medium text-slate-400 transition hover:border-emerald-500/50 hover:text-emerald-300"
                      >
                        <Target className="h-2.5 w-2.5" />
                        Definir tope
                      </span>
                    ))}
                </button>
              </div>
            );
          })}

          {/* Add new category circle */}
          <button
            type="button"
            onClick={() => {
              setEditingCategory(null);
              setManageOpen(true);
            }}
            className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-700 bg-[#121826]/50 p-5 text-center text-slate-400 transition hover:border-emerald-500/60 hover:text-emerald-300"
          >
            <div className="flex h-14 w-14 items-center justify-center rounded-full border border-dashed border-slate-600">
              <Plus className="h-6 w-6" />
            </div>
            <p className="mt-3 text-sm font-semibold">Nueva categoría</p>
            <p className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500">
              <Pencil className="h-3 w-3" /> Personalizar
            </p>
          </button>
        </section>
      )}

      <CategoriesModal
        open={manageOpen}
        categories={categories}
        initialEditCategory={editingCategory}
        defaultCurrency={profile?.defaultCurrency ?? "BOB"}
        onClose={() => {
          setManageOpen(false);
          setEditingCategory(null);
        }}
        onChanged={(msg) => {
          showToast(msg);
          loadData();
        }}
      />

      <TransactionFormModal
        open={quickTxOpen}
        initialType={tab}
        initialCategoryId={selectedCatId}
        accounts={accountsRes?.accounts ?? []}
        categories={categories}
        onClose={() => setQuickTxOpen(false)}
        onSaved={(msg) => {
          showToast(msg);
          loadData();
          refreshShellStats();
        }}
      />
    </div>
  );
}
