"use client";

import { FormEvent, useEffect, useState } from "react";
import { Flame, Repeat, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { Currency, RecurringExpenseItem } from "@/types/finance";

interface RecurringExpenseModalProps {
  open: boolean;
  expenseToEdit?: RecurringExpenseItem | null;
  defaultCurrency?: Currency;
  onClose: () => void;
  onSaved: (message: string) => void;
}

const SERVICE_PRESETS: Array<{
  name: string;
  billingType: "FIXED" | "VARIABLE";
}> = [
  { name: "Internet Hogar", billingType: "FIXED" },
  { name: "Plan Celular", billingType: "FIXED" },
  { name: "Alquiler", billingType: "FIXED" },
  { name: "Luz / Energía", billingType: "VARIABLE" },
  { name: "Agua Potable", billingType: "VARIABLE" },
  { name: "Gas Domiciliario", billingType: "VARIABLE" },
  { name: "Suscripciones", billingType: "FIXED" },
];

function toYmd(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function RecurringExpenseModal({
  open,
  expenseToEdit = null,
  defaultCurrency = "BOB",
  onClose,
  onSaved,
}: RecurringExpenseModalProps) {
  const isEditing = Boolean(expenseToEdit);

  const [name, setName] = useState("");
  const [billingType, setBillingType] = useState<"FIXED" | "VARIABLE">("FIXED");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState<Currency>(defaultCurrency);
  const [dayOfMonth, setDayOfMonth] = useState("5");
  const [nextDueYmd, setNextDueYmd] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (expenseToEdit) {
      setName(expenseToEdit.name);
      setBillingType(expenseToEdit.billingType || "FIXED");
      setAmount(String(expenseToEdit.amount));
      setCurrency(expenseToEdit.currency);
      setDayOfMonth(String(expenseToEdit.dayOfMonth));
      setNextDueYmd(toYmd(expenseToEdit.nextDueDate));
      setNotes(expenseToEdit.notes ?? "");
    } else {
      setName("");
      setBillingType("FIXED");
      setAmount("");
      setCurrency(defaultCurrency);
      setDayOfMonth("5");
      setNextDueYmd("");
      setNotes("");
    }
  }, [open, expenseToEdit, defaultCurrency]);

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const numAmount = Number(amount);
    const numDay = Number(dayOfMonth);
    if (name.trim().length < 2) {
      setError("Escribe el nombre del servicio o pago.");
      return;
    }
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setError("Ingresa un monto válido.");
      return;
    }
    if (!Number.isInteger(numDay) || numDay < 1 || numDay > 31) {
      setError("El día habitual de pago debe estar entre 1 y 31.");
      return;
    }

    const nextDueIso = nextDueYmd
      ? new Date(`${nextDueYmd}T12:00:00`).toISOString()
      : undefined;

    setSubmitting(true);
    try {
      if (isEditing && expenseToEdit) {
        await apiFetch(`/goals/recurring/${expenseToEdit.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            name: name.trim(),
            billingType,
            amount: Number(numAmount.toFixed(2)),
            dayOfMonth: numDay,
            ...(nextDueIso ? { nextDueDate: nextDueIso } : {}),
            notes: notes.trim() || undefined,
          }),
        });
        onSaved(`Servicio "${name.trim()}" actualizado.`);
      } else {
        await apiFetch("/goals/recurring", {
          method: "POST",
          body: JSON.stringify({
            name: name.trim(),
            billingType,
            amount: Number(numAmount.toFixed(2)),
            currency,
            dayOfMonth: numDay,
            ...(nextDueIso ? { nextDueDate: nextDueIso } : {}),
            ...(notes.trim() ? { notes: notes.trim() } : {}),
          }),
        });
        onSaved(
          `Servicio "${name.trim()}" registrado. Finly te avisará 3 días antes del vencimiento y lo reservará en tu límite diario.`,
        );
      }
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo guardar el servicio.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-xs sm:p-4">
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-800 bg-[#121826] p-5 shadow-2xl sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-white">
              {isEditing ? "Editar servicio / pago" : "Nuevo servicio o pago mensual"}
            </h2>
            <p className="text-xs text-slate-400">
              Funciona tanto para planes fijos (Internet) como variables por
              consumo (Luz, Agua, Gas).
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
            {SERVICE_PRESETS.map((preset) => (
              <button
                key={preset.name}
                type="button"
                onClick={() => {
                  setName(preset.name);
                  setBillingType(preset.billingType);
                }}
                className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300 transition hover:border-emerald-500/60 hover:text-white"
              >
                {preset.name}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Fixed vs Variable Toggle */}
          <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-slate-950 p-1">
            <button
              type="button"
              onClick={() => setBillingType("FIXED")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                billingType === "FIXED"
                  ? "bg-emerald-500 text-slate-950"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Repeat className="h-3.5 w-3.5" />
              Tarifa fija
            </button>
            <button
              type="button"
              onClick={() => setBillingType("VARIABLE")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                billingType === "VARIABLE"
                  ? "bg-amber-400 text-slate-950"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Flame className="h-3.5 w-3.5" />
              Variable (consumo)
            </button>
          </div>

          <p className="rounded-lg border border-slate-800/80 bg-slate-950/60 px-3 py-2 text-[11px] text-slate-400">
            {billingType === "FIXED"
              ? "Ideal para Internet, alquiler, plan móvil o Netflix: siempre pagas el mismo monto."
              : "Ideal para Luz, Agua o Gas domiciliario: pones un estimado mensual y al pagar ingresas el monto EXACTO de tu factura (o de varios meses juntos)."}
          </p>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Nombre del servicio
            </label>
            <input
              type="text"
              required
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Internet Entel, Luz CRE/DELAPAZ, Gas"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="col-span-2 sm:col-span-1">
              <label className="mb-1 block text-xs font-medium text-slate-300">
                {billingType === "VARIABLE" ? "Estimado / mes" : "Monto mensual"}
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
                Día habitual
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

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Próximo vencimiento (opcional)
              </label>
              <input
                type="date"
                value={nextDueYmd}
                onChange={(e) => setNextDueYmd(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
              />
              <p className="mt-0.5 text-[10px] text-slate-500">
                Si ya debes 1 mes anterior, pon la fecha del mes atrasado.
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Código / Nota (opcional)
              </label>
              <input
                type="text"
                maxLength={200}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ej. Medidor #45210"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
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
