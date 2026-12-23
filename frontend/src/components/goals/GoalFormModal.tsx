"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { Check, Info, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatMoney, toLocalDateInput } from "@/lib/format";
import type { AccountItem, Currency, GoalItem } from "@/types/finance";
import { GOAL_ICONS, GoalIcon } from "./GoalIcon";

interface GoalFormModalProps {
  open: boolean;
  goalToEdit?: GoalItem | null;
  accounts?: AccountItem[];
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
  "#ef4444",
];

function defaultDateInMonths(months: number): string {
  const d = new Date();
  d.setMonth(d.getMonth() + months);
  return toLocalDateInput(d.toISOString());
}

function diffLocalCalendarDays(yyyyMmDd: string): number {
  const parts = yyyyMmDd.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return 1;
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const targetUtc = Date.UTC(parts[0], parts[1] - 1, parts[2]);
  return Math.round((targetUtc - todayUtc) / 86_400_000);
}

export function GoalFormModal({
  open,
  goalToEdit = null,
  accounts = [],
  defaultCurrency = "BOB",
  onClose,
  onSaved,
}: GoalFormModalProps) {
  const isEditing = Boolean(goalToEdit);

  const [name, setName] = useState("");
  const [targetAmount, setTargetAmount] = useState("");
  const [currentAmount, setCurrentAmount] = useState("0");
  const [deductFromAccount, setDeductFromAccount] = useState(false);
  const [accountId, setAccountId] = useState("");
  const [currency, setCurrency] = useState<Currency>(defaultCurrency);
  const [targetDate, setTargetDate] = useState(defaultDateInMonths(6));
  const [priority, setPriority] = useState(1);
  const [color, setColor] = useState("#3b82f6");
  const [icon, setIcon] = useState("smartphone");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const matchingAccounts = useMemo(
    () =>
      accounts.filter((a) => !a.isArchived && a.currency === currency),
    [accounts, currency],
  );

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (goalToEdit) {
      setName(goalToEdit.name);
      setTargetAmount(String(goalToEdit.targetAmount));
      setCurrentAmount(String(goalToEdit.currentAmount));
      setDeductFromAccount(false);
      setAccountId("");
      setCurrency(goalToEdit.currency);
      setTargetDate(toLocalDateInput(goalToEdit.targetDate));
      setPriority(goalToEdit.priority);
      setColor(goalToEdit.color);
      setIcon(goalToEdit.icon);
    } else {
      setName("");
      setTargetAmount("");
      setCurrentAmount("0");
      setDeductFromAccount(false);
      setCurrency(defaultCurrency);
      setTargetDate(defaultDateInMonths(6));
      setPriority(1);
      setColor("#3b82f6");
      setIcon("smartphone");
    }
  }, [open, goalToEdit, defaultCurrency]);

  useEffect(() => {
    if (
      matchingAccounts.length > 0 &&
      !matchingAccounts.some((a) => a.id === accountId)
    ) {
      setAccountId(matchingAccounts[0].id);
    } else if (matchingAccounts.length === 0) {
      setAccountId("");
    }
  }, [matchingAccounts, accountId]);

  if (!open) return null;

  const numTarget = Number(targetAmount);
  const numCurrent = isEditing ? (goalToEdit?.currentAmount ?? 0) : Number(currentAmount);
  const remaining = Math.max(
    0,
    (Number.isFinite(numTarget) ? numTarget : 0) -
      (Number.isFinite(numCurrent) ? numCurrent : 0),
  );
  const daysLeft = targetDate
    ? Math.max(1, diffLocalCalendarDays(targetDate))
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
        const cleanCurrent =
          Number.isFinite(numCurrent) && numCurrent >= 0
            ? Number(numCurrent.toFixed(2))
            : 0;
        const willDeduct = deductFromAccount && cleanCurrent > 0;
        if (willDeduct && !accountId) {
          setError(
            "Selecciona la cuenta desde donde apartarás el ahorro inicial.",
          );
          setSubmitting(false);
          return;
        }

        await apiFetch("/goals", {
          method: "POST",
          body: JSON.stringify({
            name: name.trim(),
            targetAmount: Number(numTarget.toFixed(2)),
            currentAmount: cleanCurrent,
            ...(willDeduct
              ? { deductFromAccount: true, accountId }
              : { deductFromAccount: false }),
            currency,
            targetDate: isoTarget,
            priority,
            color,
            icon,
          }),
        });
        onSaved(
          willDeduct
            ? `Objetivo "${name.trim()}" creado y ${formatMoney(cleanCurrent, currency)} apartados de tu cuenta.`
            : `Objetivo "${name.trim()}" creado. Tu límite diario ya fue actualizado.`,
        );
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
          <div className="mb-4 grid grid-cols-2 gap-2">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setName(p.name);
                  setIcon(p.icon);
                  setColor(p.color);
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/60"
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: p.color }}
                />
                <span className="truncate">{p.label}</span>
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

          {!isEditing && Number(currentAmount) > 0 && (
            <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
              <p className="text-xs font-semibold text-white">
                ¿De dónde sale este monto &ldquo;Ya ahorrado&rdquo;?
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setDeductFromAccount(true)}
                  disabled={matchingAccounts.length === 0}
                  className={`rounded-lg border p-2.5 text-left transition disabled:opacity-45 ${
                    deductFromAccount
                      ? "border-emerald-500 bg-emerald-500/15"
                      : "border-slate-800 bg-slate-900/60 hover:border-slate-700"
                  }`}
                >
                  <p className="text-xs font-bold text-white">
                    Apartar de una cuenta hoy
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Descuenta este dinero de tu banco/efectivo en Finly y lo
                    reserva para tu meta.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setDeductFromAccount(false)}
                  className={`rounded-lg border p-2.5 text-left transition ${
                    !deductFromAccount
                      ? "border-emerald-500 bg-emerald-500/15"
                      : "border-slate-800 bg-slate-900/60 hover:border-slate-700"
                  }`}
                >
                  <p className="text-xs font-bold text-white">
                    Ya lo tenía aparte (externo)
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Alcancía o ahorro fuera de tus cuentas registradas. No
                    modifica tus saldos.
                  </p>
                </button>
              </div>

              {deductFromAccount ? (
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-300">
                    Cuenta desde donde apartas (
                    {formatMoney(Number(currentAmount) || 0, currency)})
                  </label>
                  <select
                    value={accountId}
                    required
                    onChange={(e) => setAccountId(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                  >
                    {matchingAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} (
                        {formatMoney(acc.currentBalance, acc.currency)})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <p className="flex items-start gap-1.5 text-[11px] text-slate-400">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  Solo se guardará como progreso inicial en la meta sin alterar
                  tus cuentas de Finly.
                </p>
              )}
            </div>
          )}

          {/* Live savings calculator */}
          {remaining > 0 && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs">
              <p className="mb-2 font-semibold text-emerald-200">
                Plan de ahorro estimado ({daysLeft}{" "}
                {daysLeft === 1 ? "día restante" : "días restantes"}):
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

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Color
              </label>
              <div className="grid max-w-[168px] grid-cols-4 gap-2.5">
                {COLORS.map((hex) => {
                  const selected = color === hex;
                  return (
                    <button
                      key={hex}
                      type="button"
                      aria-pressed={selected}
                      aria-label={`Color ${hex}`}
                      onClick={() => setColor(hex)}
                      className={`preserve-white flex h-7 w-7 items-center justify-center rounded-full transition ${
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
                    >
                      {selected && (
                        <Check className="h-3.5 w-3.5 stroke-[3] text-white drop-shadow-xs" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Ícono
              </label>
              <div className="grid max-w-[204px] grid-cols-5 gap-1.5">
                {GOAL_ICONS.map((ic) => (
                  <button
                    key={ic}
                    type="button"
                    aria-label={`Ícono ${ic}`}
                    onClick={() => setIcon(ic)}
                    className={`flex h-8 w-8 items-center justify-center rounded-lg border transition ${
                      icon === ic
                        ? "border-emerald-500 bg-emerald-500/15 text-emerald-400 ring-2 ring-emerald-500/35"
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
