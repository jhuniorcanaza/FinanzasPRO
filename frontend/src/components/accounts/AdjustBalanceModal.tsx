"use client";

import { FormEvent, useEffect, useState } from "react";
import { Scale, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import type { AccountItem } from "@/types/finance";

interface AdjustBalanceModalProps {
  account: AccountItem | null;
  onClose: () => void;
  onAdjusted: (message: string) => void;
}

export function AdjustBalanceModal({
  account,
  onClose,
  onAdjusted,
}: AdjustBalanceModalProps) {
  const [newBalance, setNewBalance] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!account) return;
    setError(null);
    setNewBalance(String(account.currentBalance));
    setReason("");
  }, [account]);

  if (!account) return null;

  const numericNew = Number(newBalance);
  const isValid = newBalance.trim() !== "" && Number.isFinite(numericNew) && numericNew >= 0;
  const diff = isValid
    ? Number((numericNew - account.currentBalance).toFixed(2))
    : 0;
  const currencyLabel = account.currency === "USD" ? "USD" : "Bs";

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!account) return;
    setError(null);

    if (!isValid) {
      setError("Ingresa un saldo válido (0 o mayor).");
      return;
    }

    if (diff === 0) {
      onClose();
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch(`/accounts/${account.id}/adjust`, {
        method: "POST",
        body: JSON.stringify({
          newBalance: Number(numericNew.toFixed(2)),
          ...(reason.trim() ? { reason: reason.trim() } : {}),
        }),
      });
      onAdjusted(
        `Saldo de "${account.name}" ajustado a ${formatMoney(numericNew, account.currency)}.`,
      );
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo ajustar el saldo.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#121826] p-6 shadow-2xl">
        <div className="mb-5 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <Scale className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold tracking-tight text-white">
                Ajustar saldo real
              </h2>
              <p className="text-xs text-slate-400">
                {account.name} · Registrado:{" "}
                <span className="font-semibold text-white tabular-nums">
                  {formatMoney(account.currentBalance, account.currency)}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-300">
              Nuevo saldo real
            </label>
            <div className="relative flex items-center">
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                required
                autoFocus
                value={newBalance}
                onChange={(e) => setNewBalance(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 py-3 pr-16 pl-4 text-xl font-bold text-white tabular-nums outline-none transition focus:border-emerald-500"
              />
              <span className="pointer-events-none absolute right-3.5 rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-300">
                {currencyLabel}
              </span>
            </div>
          </div>

          {isValid && diff !== 0 && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${
                diff > 0
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border-rose-500/30 bg-rose-500/10 text-rose-300"
              }`}
            >
              Se registrará un ajuste de{" "}
              <span className="font-bold tabular-nums">
                {diff > 0 ? "+" : "-"}
                {formatMoney(Math.abs(diff), account.currency)}
              </span>{" "}
              para mantener cuadrado tu historial.
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-300">
              Motivo del ajuste (opcional)
            </label>
            <input
              type="text"
              maxLength={140}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ej. Cuadre con app del banco / billetera"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white outline-none transition focus:border-emerald-500"
            />
          </div>

          {error && (
            <p className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-300">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-300 transition hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
            >
              {submitting ? "Aplicando..." : "Guardar ajuste"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
