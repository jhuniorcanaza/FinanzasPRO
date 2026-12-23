"use client";

import { FormEvent, useEffect, useState } from "react";
import { Check, Pencil, Plus, Target, Trash2, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import type { CategoryItem, CategoryType, Currency } from "@/types/finance";
import { CATEGORY_ICONS, CategoryIcon } from "./CategoryIcon";

interface CategoriesModalProps {
  open: boolean;
  categories: CategoryItem[];
  initialEditCategory?: CategoryItem | null;
  defaultCurrency?: Currency;
  onClose: () => void;
  onChanged: (message: string) => void;
}

const COLORS = [
  "#f59e0b",
  "#ef4444",
  "#3b82f6",
  "#10b981",
  "#ec4899",
  "#8b5cf6",
  "#0ea5e9",
  "#14b8a6",
  "#f97316",
  "#64748b",
];

export function CategoriesModal({
  open,
  categories,
  initialEditCategory = null,
  defaultCurrency = "BOB",
  onClose,
  onChanged,
}: CategoriesModalProps) {
  const [tab, setTab] = useState<CategoryType>("EXPENSE");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [color, setColor] = useState("#f59e0b");
  const [icon, setIcon] = useState("tag");
  const [monthlyBudget, setMonthlyBudget] = useState("");
  const [budgetCurrency, setBudgetCurrency] =
    useState<Currency>(defaultCurrency);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (initialEditCategory) {
      setTab(initialEditCategory.type);
      setEditingId(initialEditCategory.id);
      setName(initialEditCategory.name);
      setColor(initialEditCategory.color);
      setIcon(initialEditCategory.icon);
      setMonthlyBudget(
        initialEditCategory.monthlyBudget !== null
          ? String(initialEditCategory.monthlyBudget)
          : "",
      );
      setBudgetCurrency(initialEditCategory.budgetCurrency || defaultCurrency);
      setError(null);
    } else {
      setEditingId(null);
      setName("");
      setColor(tab === "INCOME" ? "#10b981" : "#f59e0b");
      setIcon("tag");
      setMonthlyBudget("");
      setBudgetCurrency(defaultCurrency);
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialEditCategory]);

  if (!open) return null;

  const list = categories.filter((c) => c.type === tab);

  function resetForm(nextTab: CategoryType = tab) {
    setEditingId(null);
    setName("");
    setColor(nextTab === "INCOME" ? "#10b981" : "#f59e0b");
    setIcon("tag");
    setMonthlyBudget("");
    setBudgetCurrency(defaultCurrency);
    setError(null);
  }

  function startEdit(cat: CategoryItem) {
    setTab(cat.type);
    setEditingId(cat.id);
    setName(cat.name);
    setColor(cat.color);
    setIcon(cat.icon);
    setMonthlyBudget(
      cat.monthlyBudget !== null ? String(cat.monthlyBudget) : "",
    );
    setBudgetCurrency(cat.budgetCurrency || defaultCurrency);
    setError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setError("El nombre debe tener al menos 2 caracteres.");
      return;
    }

    let parsedBudget: number | null = null;
    if (tab === "EXPENSE" && monthlyBudget.trim() !== "") {
      const n = Number(monthlyBudget);
      if (!Number.isFinite(n) || n <= 0) {
        setError("El presupuesto mensual debe ser un monto mayor a 0.");
        return;
      }
      parsedBudget = Number(n.toFixed(2));
    }

    setSaving(true);
    try {
      if (editingId) {
        await apiFetch(`/categories/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify({
            name: trimmed,
            color,
            icon,
            ...(tab === "EXPENSE"
              ? { monthlyBudget: parsedBudget, budgetCurrency }
              : {}),
          }),
        });
        onChanged(
          parsedBudget
            ? `Categoría "${trimmed}" actualizada (tope ${formatMoney(parsedBudget, budgetCurrency)}/mes).`
            : `Categoría "${trimmed}" actualizada.`,
        );
      } else {
        await apiFetch("/categories", {
          method: "POST",
          body: JSON.stringify({
            name: trimmed,
            type: tab,
            color,
            icon,
            ...(tab === "EXPENSE" && parsedBudget !== null
              ? { monthlyBudget: parsedBudget, budgetCurrency }
              : {}),
          }),
        });
        onChanged(`Categoría "${trimmed}" creada.`);
      }
      resetForm(tab);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo guardar la categoría.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(cat: CategoryItem) {
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/categories/${cat.id}`, { method: "DELETE" });
      setConfirmDeleteId(null);
      if (editingId === cat.id) resetForm(tab);
      onChanged(`Categoría "${cat.name}" eliminada.`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo eliminar la categoría.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-2 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="max-h-[90dvh] w-full max-w-xl overflow-x-hidden overflow-y-auto rounded-2xl border border-slate-800 bg-[#121826] p-4 shadow-2xl sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-white sm:text-lg">
              Categorías y presupuestos mensuales
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Personaliza tus categorías y define un tope mensual con alertas
              automáticas al 80% y 100%.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="mb-4 grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-slate-950 p-1">
          <button
            type="button"
            onClick={() => {
              setTab("EXPENSE");
              resetForm("EXPENSE");
            }}
            className={`rounded-lg py-1.5 text-xs font-semibold transition ${
              tab === "EXPENSE"
                ? "bg-rose-500 text-white"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Gastos ({categories.filter((c) => c.type === "EXPENSE").length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("INCOME");
              resetForm("INCOME");
            }}
            className={`rounded-lg py-1.5 text-xs font-semibold transition ${
              tab === "INCOME"
                ? "bg-emerald-500 text-slate-950"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Ingresos ({categories.filter((c) => c.type === "INCOME").length})
          </button>
        </div>

        {/* Create / Edit form */}
        <form
          onSubmit={handleSubmit}
          className="mb-5 space-y-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3 sm:p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-white">
              {editingId ? "Editando categoría" : "Nueva categoría"}
            </p>
            {editingId && (
              <button
                type="button"
                onClick={() => resetForm(tab)}
                className="text-[11px] text-slate-400 hover:text-white"
              >
                Cancelar edición
              </button>
            )}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              required
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                tab === "EXPENSE"
                  ? "Ej. Pasajes, Comida, Gimnasio"
                  : "Ej. Freelance, Comisión"
              }
              className="min-w-0 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500 sm:flex-1"
            />
            <button
              type="submit"
              disabled={saving}
              className="inline-flex w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60 sm:w-auto sm:py-2"
            >
              {editingId ? (
                <Check className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <Plus className="h-3.5 w-3.5 shrink-0" />
              )}
              {editingId ? "Guardar cambios" : "Agregar"}
            </button>
          </div>

          {/* Optional monthly budget for EXPENSE categories */}
          {tab === "EXPENSE" && (
            <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-3">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
                  <Target className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  Presupuesto máximo mensual (opcional)
                </label>
                {monthlyBudget && (
                  <button
                    type="button"
                    onClick={() => setMonthlyBudget("")}
                    className="text-[11px] text-slate-400 hover:text-rose-300"
                  >
                    Quitar tope
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={monthlyBudget}
                  onChange={(e) => setMonthlyBudget(e.target.value)}
                  placeholder="Ej. 250 (vacío = sin límite)"
                  className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm font-semibold text-white outline-none focus:border-emerald-500"
                />
                <select
                  value={budgetCurrency}
                  onChange={(e) =>
                    setBudgetCurrency(e.target.value as Currency)
                  }
                  className="w-20 shrink-0 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-white outline-none focus:border-emerald-500"
                >
                  <option value="BOB">Bs</option>
                  <option value="USD">USD</option>
                </select>
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                Finly te avisará en ámbar al llegar al 80% y en rojo si superas
                el 100% este mes.
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            {COLORS.map((hex) => {
              const selected = color === hex;
              return (
                <button
                  key={hex}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setColor(hex)}
                  className={`preserve-white flex h-6 w-6 items-center justify-center rounded-full transition ${
                    selected
                      ? "scale-105"
                      : "opacity-80 hover:scale-105 hover:opacity-100"
                  }`}
                  style={{
                    backgroundColor: hex,
                    ...(selected
                      ? {
                          boxShadow:
                            "0 0 0 2px var(--bg-card), 0 0 0 4px var(--text-main)",
                        }
                      : {}),
                  }}
                  aria-label={`Color ${hex}`}
                >
                  {selected && (
                    <Check className="h-3.5 w-3.5 stroke-[3] text-white drop-shadow-xs" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {CATEGORY_ICONS.map((ic) => (
              <button
                key={ic}
                type="button"
                onClick={() => setIcon(ic)}
                className={`flex h-7 w-7 items-center justify-center rounded-md border ${
                  icon === ic
                    ? "border-emerald-400 bg-emerald-500/15 text-emerald-300"
                    : "border-slate-800 bg-slate-900 text-slate-400 hover:text-white"
                }`}
                aria-label={`Ícono ${ic}`}
              >
                <CategoryIcon icon={ic} className="h-3.5 w-3.5" />
              </button>
            ))}
          </div>

          {error && (
            <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-300">
              {error}
            </p>
          )}
        </form>

        {/* Category list */}
        <div className="divide-y divide-slate-800/80 rounded-xl border border-slate-800 bg-slate-950/50">
          {list.map((cat) => {
            const confirming = confirmDeleteId === cat.id;
            const hasBudget =
              cat.type === "EXPENSE" && cat.monthlyBudget !== null;
            const pct = cat.budgetUsagePercent ?? 0;

            return (
              <div
                key={cat.id}
                className="flex items-center justify-between gap-2 px-3 py-2.5 sm:px-3.5"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <div
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                    style={{
                      backgroundColor: `${cat.color}22`,
                      color: cat.color,
                    }}
                  >
                    <CategoryIcon icon={cat.icon} className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <p className="truncate text-sm font-medium text-white">
                        {cat.name}
                      </p>
                      {hasBudget && (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            cat.budgetStatus === "EXCEEDED"
                              ? "bg-rose-500/15 text-rose-300"
                              : cat.budgetStatus === "WARNING"
                                ? "bg-amber-500/15 text-amber-300"
                                : "bg-emerald-500/15 text-emerald-300"
                          }`}
                        >
                          {formatMoney(cat.spentThisMonth, cat.budgetCurrency)}{" "}
                          /{" "}
                          {formatMoney(
                            cat.monthlyBudget ?? 0,
                            cat.budgetCurrency,
                          )}{" "}
                          ({Math.round(pct)}%)
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {cat.transactionCount}{" "}
                      {cat.transactionCount === 1
                        ? "movimiento"
                        : "movimientos"}
                      {cat.type === "EXPENSE" && !hasBudget
                        ? " · Sin tope mensual"
                        : ""}
                    </p>
                  </div>
                </div>

                {confirming ? (
                  <div className="flex shrink-0 items-center gap-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="rounded px-2 py-1 text-slate-300 hover:bg-slate-800"
                    >
                      No
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleDelete(cat)}
                      className="rounded bg-rose-500 px-2.5 py-1 font-semibold text-white hover:bg-rose-400"
                    >
                      Borrar
                    </button>
                  </div>
                ) : (
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => startEdit(cat)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                      title="Editar categoría / presupuesto"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(cat.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                      title="Eliminar"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-4 flex justify-end border-t border-slate-800/80 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 transition hover:bg-slate-800 hover:text-white"
          >
            Cancelar / Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
