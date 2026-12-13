"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Loader2, Pencil, Plus, SlidersHorizontal } from "lucide-react";
import { CategoriesModal } from "@/components/transactions/CategoriesModal";
import { CategoryIcon } from "@/components/transactions/CategoryIcon";
import { TransactionFormModal } from "@/components/transactions/TransactionFormModal";
import { useUserProfile } from "@/components/UserProfileContext";
import { apiFetch } from "@/lib/api";
import type {
  AccountsResponse,
  CategoryItem,
  CategoryType,
} from "@/types/finance";

export default function CategoriesPage() {
  const { refreshShellStats } = useUserProfile();
  const [tab, setTab] = useState<CategoryType>("EXPENSE");
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [accountsRes, setAccountsRes] = useState<AccountsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [manageOpen, setManageOpen] = useState(false);
  const [quickTxOpen, setQuickTxOpen] = useState(false);
  const [selectedCatId, setSelectedCatId] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 4000);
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

  const filtered = useMemo(
    () => categories.filter((c) => c.type === tab),
    [categories, tab],
  );
  const hasAccounts = (accountsRes?.accounts.filter((a) => !a.isArchived).length ?? 0) > 0;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Categorías
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Toca cualquier círculo para registrar un movimiento rápido en esa
            categoría, o personaliza tus íconos y colores.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setManageOpen(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
        >
          <SlidersHorizontal className="h-4 w-4" />
          Crear / Editar categorías
        </button>
      </div>

      {/* Tabs GASTOS | INGRESOS (inspired by user's screenshot 3) */}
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

      {loading ? (
        <div className="flex items-center justify-center py-16 text-sm text-slate-400">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-400" />
          Cargando categorías...
        </div>
      ) : (
        <section className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
          {filtered.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                if (hasAccounts) {
                  setSelectedCatId(cat.id);
                  setQuickTxOpen(true);
                } else {
                  setManageOpen(true);
                }
              }}
              className="group flex flex-col items-center rounded-2xl border border-slate-800 bg-[#121826] p-5 text-center transition hover:-translate-y-0.5 hover:border-slate-600"
            >
              <div
                className="preserve-white flex h-16 w-16 items-center justify-center rounded-full text-white shadow-lg transition group-hover:scale-105"
                style={{
                  backgroundColor: cat.color,
                  boxShadow: `0 8px 24px -6px ${cat.color}66`,
                }}
              >
                <CategoryIcon icon={cat.icon} className="h-7 w-7" />
              </div>
              <p className="mt-3 text-sm font-semibold text-white">
                {cat.name}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                {cat.transactionCount}{" "}
                {cat.transactionCount === 1 ? "registro" : "registros"}
              </p>
            </button>
          ))}

          {/* Add new category circle */}
          <button
            type="button"
            onClick={() => setManageOpen(true)}
            className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-700 bg-[#121826]/50 p-5 text-center text-slate-400 transition hover:border-emerald-500/60 hover:text-emerald-300"
          >
            <div className="flex h-16 w-16 items-center justify-center rounded-full border border-dashed border-slate-600">
              <Plus className="h-7 w-7" />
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
        onClose={() => setManageOpen(false)}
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
