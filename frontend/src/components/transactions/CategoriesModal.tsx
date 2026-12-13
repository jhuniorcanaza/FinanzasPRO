"use client";

import { FormEvent, useState } from "react";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { CategoryItem, CategoryType } from "@/types/finance";
import { CATEGORY_ICONS, CategoryIcon } from "./CategoryIcon";

interface CategoriesModalProps {
  open: boolean;
  categories: CategoryItem[];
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
  "#14b8a6",
  "#f97316",
  "#64748b",
];

export function CategoriesModal({
  open,
  categories,
  onClose,
  onChanged,
}: CategoriesModalProps) {
  const [tab, setTab] = useState<CategoryType>("EXPENSE");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [color, setColor] = useState("#f59e0b");
  const [icon, setIcon] = useState("tag");
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const list = categories.filter((c) => c.type === tab);

  function resetForm(nextTab: CategoryType = tab) {
    setEditingId(null);
    setName("");
    setColor(nextTab === "INCOME" ? "#10b981" : "#f59e0b");
    setIcon("tag");
    setError(null);
  }

  function startEdit(cat: CategoryItem) {
    setEditingId(cat.id);
    setName(cat.name);
    setColor(cat.color);
    setIcon(cat.icon);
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

    setSaving(true);
    try {
      if (editingId) {
        await apiFetch(`/categories/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify({ name: trimmed, color, icon }),
        });
        onChanged(`Categoría "${trimmed}" actualizada.`);
      } else {
        await apiFetch("/categories", {
          method: "POST",
          body: JSON.stringify({ name: trimmed, type: tab, color, icon }),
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-800 bg-[#121826] p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-white">
              Gestionar categorías
            </h2>
            <p className="text-xs text-slate-400">
              Personaliza tus categorías de gastos e ingresos.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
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
          className="mb-5 space-y-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4"
        >
          <div className="flex items-center justify-between">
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

          <div className="flex gap-2">
            <input
              type="text"
              required
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                tab === "EXPENSE"
                  ? "Ej. Gimnasio, Café, Internet"
                  : "Ej. Freelance, Comisión"
              }
              className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
            >
              <Plus className="h-3.5 w-3.5" />
              {editingId ? "Guardar" : "Agregar"}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {COLORS.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => setColor(hex)}
                className={`h-5 w-5 rounded-full border-2 ${
                  color === hex ? "scale-110 border-white" : "border-transparent"
                }`}
                style={{ backgroundColor: hex }}
                aria-label={`Color ${hex}`}
              />
            ))}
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
            return (
              <div
                key={cat.id}
                className="flex items-center justify-between gap-2 px-3.5 py-2.5"
              >
                <div className="flex items-center gap-2.5">
                  <div
                    className="flex h-8 w-8 items-center justify-center rounded-lg"
                    style={{
                      backgroundColor: `${cat.color}22`,
                      color: cat.color,
                    }}
                  >
                    <CategoryIcon icon={cat.icon} className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-white">{cat.name}</p>
                    <p className="text-[11px] text-slate-400">
                      {cat.transactionCount}{" "}
                      {cat.transactionCount === 1
                        ? "movimiento"
                        : "movimientos"}
                    </p>
                  </div>
                </div>

                {confirming ? (
                  <div className="flex items-center gap-1.5 text-xs">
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
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => startEdit(cat)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                      title="Editar"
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
      </div>
    </div>
  );
}
