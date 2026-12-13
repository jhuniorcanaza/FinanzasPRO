"use client";

import { FormEvent, useEffect, useState } from "react";
import { X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { Currency, RecurringExpenseItem } from "@/types/finance";

interface RecurringExpenseModalProps {
  open: boolean;
  expenseToEdit?: RecurringExpenseItem | null;
  defaultCurrency?: Currency;
  onClose: () => void;
  onSaved: (message: string) => void;
}

const FIXED_PRESETS = [
  "Internet Hogar",
  "Plan Celular",
  "Alquiler",
  "Luz / Agua",
  "Gimnasio",
  "Suscripciones",
];

export function RecurringExpenseModal({
  open,
  expenseToEdit = null,
  defaultCurrency = "BOB",
  onClose,
  onSaved,
}: RecurringExpenseModalProps) {
  const isEditing = Boolean(expenseToEdit);

  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState<Currency>(defaultCurrency);
  const [dayOfMonth, setDayOfMonth] = useState("5");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (expenseToEdit) {
      setName(expenseToEdit.name);
      setAmount(String(expenseToEdit.amount));
      setCurrency(expenseToEdit.currency);
      setDayOfMonth(String(expenseToEdit.dayOfMonth));
    } else {
      setName("");
      setAmount("");
      setCurrency(defaultCurrency);
      setDayOfMonth("5");
    }
  }, [open, expenseToEdit, defaultCurrency]);

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const numAmount = Number(amount);
    const numDay = Number(dayOfMonth);
    if (name.trim().length < 2) {
      setError("Escribe el nombre del gasto fijo.");
      return;
    }
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setError("Ingresa un monto válido.");
      return;
    }
    if (!Number.isInteger(numDay) || numDay < 1 || numDay > 31) {
      setError("El día de pago debe estar entre 1 y 31.");
      return;
    }

    setSubmitting(true);
    try {
      if (isEditing && expenseToEdit) {
        await apiFetch(`/goals/recurring/${expenseToEdit.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            name: name.trim(),
            amount: Number(numAmount.toFixed(2)),
            dayOfMonth: numDay,
          }),
        });
        onSaved(`Gasto fijo "${name.trim()}" actualizado.`);
      } else {
        await apiFetch("/goals/recurring", {
          method: "POST",
          body: JSON.stringify({
            name: name.trim(),
            amount: Number(numAmount.toFixed(2)),
            currency,
            dayOfMonth: numDay,
          }),
        });
        onSaved(
          `Gasto fijo "${name.trim()}" agregado. Ya se descuenta al calcular tu límite diario.`,
        );
      }
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo guardar el gasto fijo.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#121826] p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-white">
              {isEditing ? "Editar gasto fijo" : "Agregar gasto fijo mensual"}
            </h2>
            <p className="text-xs text-slate-400">
              Se reserva automáticamente en el cálculo de tu límite diario.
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
            {FIXED_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setName(preset)}
                className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300 hover:border-emerald-500/60 hover:text-white"
              >
                {preset}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Concepto
            </label>
            <input
              type="text"
              required
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Internet, Plan móvil, Alquiler"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-500"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-1">
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Monto
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="180"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-bold text-white outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Moneda
              </label>
              <select
                value={currency}
                disabled={isEditing}
                onChange={(e) => setCurrency(e.target.value as Currency)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm text-white outline-none focus:border-emerald-500 disabled:opacity-50"
              >
                <option value="BOB">Bs</option>
                <option value="USD">USD</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Día pago
              </label>
              <input
                type="number"
                min="1"
                max="31"
                required
                value={dayOfMonth}
                onChange={(e) => setDayOfMonth(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
              />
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
              {submitting ? "Guardando..." : "Guardar"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
