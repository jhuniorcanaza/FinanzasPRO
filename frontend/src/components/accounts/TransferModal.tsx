"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { ArrowDownUp, ArrowRight, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatMoney, toLocalDateTimeInput } from "@/lib/format";
import type { AccountItem } from "@/types/finance";

interface TransferModalProps {
  open: boolean;
  accounts: AccountItem[];
  preselectedFromId?: string | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function TransferModal({
  open,
  accounts,
  preselectedFromId,
  onClose,
  onSuccess,
}: TransferModalProps) {
  const activeAccounts = useMemo(
    () => accounts.filter((a) => !a.isArchived),
    [accounts],
  );

  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [amount, setAmount] = useState("");
  const [destinationAmount, setDestinationAmount] = useState("");
  const [description, setDescription] = useState("");
  const [notes, setNotes] = useState("");
  const [dateValue, setDateValue] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || activeAccounts.length < 2) return;
    setError(null);
    const initialFrom =
      preselectedFromId && activeAccounts.some((a) => a.id === preselectedFromId)
        ? preselectedFromId
        : activeAccounts[0].id;
    const initialTo =
      activeAccounts.find((a) => a.id !== initialFrom)?.id ?? "";
    setFromId(initialFrom);
    setToId(initialTo);
    setAmount("");
    setDestinationAmount("");
    setDescription("");
    setNotes("");
    setDateValue(toLocalDateTimeInput());
  }, [open, activeAccounts, preselectedFromId]);

  const fromAccount = activeAccounts.find((a) => a.id === fromId);
  const toAccount = activeAccounts.find((a) => a.id === toId);
  const isCrossCurrency =
    Boolean(fromAccount && toAccount) &&
    fromAccount!.currency !== toAccount!.currency;

  const numericAmount = Number(amount);
  const numericDestAmount = isCrossCurrency
    ? Number(destinationAmount)
    : numericAmount;

  const hasValidAmount = Number.isFinite(numericAmount) && numericAmount > 0;
  const hasValidDest =
    !isCrossCurrency ||
    (Number.isFinite(numericDestAmount) && numericDestAmount > 0);

  const insufficientBalance =
    Boolean(fromAccount) &&
    fromAccount!.type !== "CREDIT_CARD" &&
    hasValidAmount &&
    numericAmount > fromAccount!.currentBalance;

  if (!open) return null;

  function swapAccounts() {
    setFromId(toId);
    setToId(fromId);
    setDestinationAmount("");
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!fromAccount || !toAccount) {
      setError("Selecciona cuenta origen y cuenta destino.");
      return;
    }
    if (fromAccount.id === toAccount.id) {
      setError("Origen y destino deben ser cuentas distintas.");
      return;
    }
    if (!hasValidAmount) {
      setError("Ingresa un monto mayor a 0.");
      return;
    }
    if (insufficientBalance) {
      setError(
        `Saldo insuficiente en ${fromAccount.name}. Disponible: ${formatMoney(fromAccount.currentBalance, fromAccount.currency)}.`,
      );
      return;
    }
    if (!hasValidDest) {
      setError(
        `Indica cuánto dinero llega en ${toAccount.currency} para el cambio de divisa.`,
      );
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch("/accounts/transfer", {
        method: "POST",
        body: JSON.stringify({
          fromAccountId: fromAccount.id,
          toAccountId: toAccount.id,
          amount: Number(numericAmount.toFixed(2)),
          ...(isCrossCurrency
            ? { destinationAmount: Number(numericDestAmount.toFixed(2)) }
            : {}),
          ...(description.trim() ? { description: description.trim() } : {}),
          ...(notes.trim() ? { notes: notes.trim() } : {}),
          ...(dateValue ? { date: new Date(dateValue).toISOString() } : {}),
        }),
      });
      onSuccess(
        `Traspaso de ${formatMoney(numericAmount, fromAccount.currency)} (${fromAccount.name} → ${toAccount.name}) registrado.`,
      );
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo realizar el traspaso.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-800 bg-[#121826] p-6 shadow-2xl">
        <div className="mb-5 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-white">Traspaso interno</h2>
            <p className="text-xs text-slate-400">
              Mueve dinero entre tus cuentas (ej. BCP → Efectivo) sin contarlo
              como gasto.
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

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Sale de (Cuenta origen)
              </label>
              <select
                value={fromId}
                onChange={(e) => {
                  const nextFrom = e.target.value;
                  setFromId(nextFrom);
                  if (nextFrom === toId) {
                    const other = activeAccounts.find((a) => a.id !== nextFrom);
                    if (other) setToId(other.id);
                  }
                }}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
              >
                {activeAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} — {formatMoney(acc.currentBalance, acc.currency)}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex justify-center">
              <button
                type="button"
                onClick={swapAccounts}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-medium text-slate-300 transition hover:border-emerald-500/60 hover:text-white"
              >
                <ArrowDownUp className="h-3.5 w-3.5" />
                Invertir cuentas
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Entra a (Cuenta destino)
              </label>
              <select
                value={toId}
                onChange={(e) => setToId(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
              >
                {activeAccounts
                  .filter((acc) => acc.id !== fromId)
                  .map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} —{" "}
                      {formatMoney(acc.currentBalance, acc.currency)}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs font-medium text-slate-300">
                Monto a transferir (
                {fromAccount?.currency === "USD" ? "USD" : "Bs"})
              </label>
              {fromAccount && fromAccount.currentBalance > 0 && (
                <button
                  type="button"
                  onClick={() => setAmount(String(fromAccount.currentBalance))}
                  className="text-[11px] font-medium text-emerald-400 hover:underline"
                >
                  Usar todo (
                  {formatMoney(
                    fromAccount.currentBalance,
                    fromAccount.currency,
                  )}
                  )
                </button>
              )}
            </div>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="Ej. 200.00"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
            />
          </div>

          {isCrossCurrency && toAccount && fromAccount && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5">
              <label className="mb-1 block text-xs font-medium text-amber-200">
                Cambio de divisa ({fromAccount.currency} → {toAccount.currency})
                — Monto exacto que recibe {toAccount.name}
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={destinationAmount}
                onChange={(e) => setDestinationAmount(e.target.value)}
                placeholder={`Monto en ${toAccount.currency}`}
                className="w-full rounded-lg border border-amber-500/40 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-amber-400"
              />
              {hasValidAmount && hasValidDest && (
                <p className="mt-1.5 text-[11px] text-amber-300">
                  Tipo de cambio aplicado:{" "}
                  {fromAccount.currency === "BOB"
                    ? `${(numericAmount / numericDestAmount).toFixed(2)} Bs por 1 USD`
                    : `${(numericDestAmount / numericAmount).toFixed(2)} Bs por 1 USD`}
                </p>
              )}
            </div>
          )}

          {fromAccount && toAccount && hasValidAmount && (
            <div
              className={`rounded-xl border p-3.5 text-xs ${
                insufficientBalance
                  ? "border-rose-500/40 bg-rose-500/10 text-rose-200"
                  : "border-slate-800 bg-slate-950/80 text-slate-300"
              }`}
            >
              <p className="mb-2 font-semibold text-white">
                Vista previa de saldos tras el traspaso:
              </p>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">{fromAccount.name}:</span>
                  <span className="flex items-center gap-1.5 font-medium">
                    <span>
                      {formatMoney(
                        fromAccount.currentBalance,
                        fromAccount.currency,
                      )}
                    </span>
                    <ArrowRight className="h-3 w-3 text-slate-500" />
                    <span
                      className={
                        insufficientBalance
                          ? "font-bold text-rose-400"
                          : "text-amber-300"
                      }
                    >
                      {formatMoney(
                        fromAccount.currentBalance - numericAmount,
                        fromAccount.currency,
                      )}
                    </span>
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">{toAccount.name}:</span>
                  <span className="flex items-center gap-1.5 font-medium">
                    <span>
                      {formatMoney(
                        toAccount.currentBalance,
                        toAccount.currency,
                      )}
                    </span>
                    <ArrowRight className="h-3 w-3 text-slate-500" />
                    <span className="text-emerald-400">
                      {formatMoney(
                        toAccount.currentBalance +
                          (hasValidDest ? numericDestAmount : 0),
                        toAccount.currency,
                      )}
                    </span>
                  </span>
                </div>
              </div>
              {insufficientBalance && (
                <p className="mt-2 font-medium text-rose-300">
                  Saldo insuficiente en {fromAccount.name}.
                </p>
              )}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Fecha y hora
              </label>
              <input
                type="datetime-local"
                value={dateValue}
                onChange={(e) => setDateValue(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Descripción (opcional)
              </label>
              <input
                type="text"
                maxLength={140}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={
                  fromAccount && toAccount
                    ? `${fromAccount.name} → ${toAccount.name}`
                    : "Ej. Retiro de cajero"
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Nota adicional (opcional)
            </label>
            <input
              type="text"
              maxLength={300}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Cajero automático / Transferencia QR"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-500"
            />
          </div>

          {error && (
            <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || insufficientBalance}
              className="rounded-lg bg-emerald-500 px-5 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? "Transfiriendo..." : "Confirmar traspaso"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
