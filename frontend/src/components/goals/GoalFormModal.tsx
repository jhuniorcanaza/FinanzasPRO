"use client";

import { FormEvent, useEffect, useState } from "react";
import { X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import type { Currency, GoalItem } from "@/types/finance";
import { GOAL_ICONS, GoalIcon } from "./GoalIcon";

interface GoalFormModalProps {
  open: boolean;
  goalToEdit?: GoalItem | null;
  defaultCurrency?: Currency;
  onClose: () => void;
  onSaved: (message: string) => void;
}

const PRESETS = [
  { label: "Celular gama alta", name: "Celular gama alta", icon: "smartphone", color: "#3b82f6" },
  { label: "Fondo de emergencia", name: "Fondo de emergencia", icon: "shield", color: "#10b981" },
  { label: "Laptop / PC", name: "Laptop nueva", icon: "laptop", color: "#8b5cf6" },
  { label: "Viaje", name: "Viaje", icon: "plane", color: "#f59e0b" },
];

const COLORS = [
  "#3b82f6",
  "#10b981",
  "#8b5cf6",
  "#f59e0b",
  "#ec4899",
  "#14b8a6",
  "#f97316",
];

function defaultDateInMonths(months: number): string {
  const d = new Date();
  d.setMonth(d.getMonth() + months);
  return d.toISOString().slice(0, 10);
}

export function GoalFormModal({
  open,
  goalToEdit = null,
  defaultCurrency = "BOB",
  onClose,
  onSaved,
}: GoalFormModalProps) {
  const isEditing = Boolean(goalToEdit);

  const [name, setName] = useState("");
  const [targetAmount, setTargetAmount] = useState("");
  const [currentAmount, setCurrentAmount] = useState("0");
  const [currency, setCurrency] = useState<Currency>(defaultCurrency);
  const [targetDate, setTargetDate] = useState(defaultDateInMonths(6));
  const [priority, setPriority] = useState(1);
  const [color, setColor] = useState("#3b82f6");
  const [icon, setIcon] = useState("smartphone");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (goalToEdit) {
      setName(goalToEdit.name);
      setTargetAmount(String(goalToEdit.targetAmount));
      setCurrentAmount(String(goalToEdit.currentAmount));
      setCurrency(goalToEdit.currency);
      setTargetDate(new Date(goalToEdit.targetDate).toISOString().slice(0, 10));
      setPriority(goalToEdit.priority);
      setColor(goalToEdit.color);
      setIcon(goalToEdit.icon);
    } else {
      setName("");
      setTargetAmount("");
      setCurrentAmount("0");
      setCurrency(defaultCurrency);
      setTargetDate(defaultDateInMonths(6));
      setPriority(1);
      setColor("#3b82f6");
      setIcon("smartphone");
    }
  }, [open, goalToEdit, defaultCurrency]);

  if (!open) return null;

  const numTarget = Number(targetAmount);
  const numCurrent = isEditing ? (goalToEdit?.currentAmount ?? 0) : Number(currentAmount);
  const remaining = Math.max(
    0,
    (Number.isFinite(numTarget) ? numTarget : 0) -
      (Number.isFinite(numCurrent) ? numCurrent : 0),
  );
  const today = new Date();
  const chosenDate = targetDate ? new Date(`${targetDate}T23:59:59`) : null;
  const daysLeft = chosenDate
    ? Math.max(
        1,
        Math.ceil(
          (chosenDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24),
        ),
      )
    : 1;
  const perDay = remaining / daysLeft;
  const perWeek = Math.min(remaining, perDay * 7);
  const perMonth = Math.min(remaining, perDay * 30);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (name.trim().length < 2) {
      setError("Escribe el nombre del objetivo.");
      return;
    }
    if (!Number.isFinite(numTarget) || numTarget < 1) {
      setError("Ingresa un monto objetivo válido.");
      return;
    }
    if (!targetDate) {
      setError("Elige la fecha en que quieres lograrlo.");
      return;
    }

    setSubmitting(true);
    try {
      const isoTarget = new Date(`${targetDate}T23:59:59`).toISOString();
      if (isEditing && goalToEdit) {
        await apiFetch(`/goals/${goalToEdit.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            name: name.trim(),
            targetAmount: Number(numTarget.toFixed(2)),
            targetDate: isoTarget,
            priority,
            color,
            icon,
          }),
        });
        onSaved(`Objetivo "${name.trim()}" actualizado.`);
      } else {
        await apiFetch("/goals", {
          method: "POST",
          body: JSON.stringify({
            name: name.trim(),
            targetAmount: Number(numTarget.toFixed(2)),
            currentAmount: Number(
              (Number.isFinite(numCurrent) && numCurrent >= 0
                ? numCurrent
                : 0
              ).toFixed(2),
            ),
            currency,
            targetDate: isoTarget,
            priority,
            color,
            icon,
          }),
        });
        onSaved(`Objetivo "${name.trim()}" creado. Tu límite diario ya fue actualizado.`);
      }
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo guardar el objetivo.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-800 bg-[#121826] p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-white">
              {isEditing ? "Editar objetivo" : "Nuevo objetivo de ahorro"}
            </h2>
            <p className="text-xs text-slate-400">
              Calcularemos exactamente cuánto ahorrar al día, semana y mes.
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

        {!isEditing && (
          <div className="mb-4 flex flex-wrap gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setName(p.name);
                  setIcon(p.icon);
                  setColor(p.color);
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-xs text-slate-200 hover:border-emerald-500/60"
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: p.color }}
                />
                {p.label}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              ¿Qué quieres lograr o comprar?
            </label>
            <input
              type="text"
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Celular gama alta (iPhone / Galaxy S)"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Monto meta ({currency === "USD" ? "USD" : "Bs"})
              </label>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                value={targetAmount}
                onChange={(e) => setTargetAmount(e.target.value)}
                placeholder="Ej. 5000"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm font-bold text-white outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Fecha objetivo
              </label>
              <input
                type="date"
                required
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {!isEditing && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Ya ahorrado
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={currentAmount}
                  onChange={(e) => setCurrentAmount(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Moneda
              </label>
              <select
                value={currency}
                disabled={isEditing}
                onChange={(e) => setCurrency(e.target.value as Currency)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500 disabled:opacity-50"
              >
                <option value="BOB">Bolivianos (Bs)</option>
                <option value="USD">Dólares (USD)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Prioridad
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
              >
                <option value={1}>Alta</option>
                <option value={2}>Media</option>
                <option value={3}>Baja</option>
              </select>
            </div>
          </div>

          {/* Live savings calculator */}
          {remaining > 0 && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs">
              <p className="mb-2 font-semibold text-emerald-200">
                Plan de ahorro estimado ({daysLeft} días restantes):
              </p>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-slate-950/70 p-2">
                  <p className="text-[10px] text-slate-400">Al día</p>
                  <p className="font-bold text-white">
                    {formatMoney(perDay, currency)}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-950/70 p-2">
                  <p className="text-[10px] text-slate-400">A la semana</p>
                  <p className="font-bold text-white">
                    {formatMoney(perWeek, currency)}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-950/70 p-2">
                  <p className="text-[10px] text-slate-400">Al mes</p>
                  <p className="font-bold text-emerald-300">
                    {formatMoney(perMonth, currency)}
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Color
              </label>
              <div className="flex flex-wrap gap-2">
                {COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setColor(hex)}
                    className={`h-6 w-6 rounded-full border-2 ${
                      color === hex ? "scale-110 border-white" : "border-transparent"
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Ícono
              </label>
              <div className="flex flex-wrap gap-1.5">
                {GOAL_ICONS.map((ic) => (
                  <button
                    key={ic}
                    type="button"
                    onClick={() => setIcon(ic)}
                    className={`flex h-8 w-8 items-center justify-center rounded-lg border ${
                      icon === ic
                        ? "border-emerald-400 bg-emerald-500/15 text-emerald-300"
                        : "border-slate-800 bg-slate-950 text-slate-400 hover:text-white"
                    }`}
                  >
                    <GoalIcon icon={ic} className="h-4 w-4" />
                  </button>
                ))}
              </div>
            </div>
          </div>

          {error && (
            <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-emerald-500 px-5 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {submitting
                ? "Guardando..."
                : isEditing
                  ? "Guardar cambios"
                  : "Crear objetivo"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
