"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Info, ShoppingBag, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import type { AccountItem, GoalItem } from "@/types/finance";

interface GoalMovementModalProps {
  goal: GoalItem | null;
  mode: "contribute" | "withdraw" | "spend";
  accounts: AccountItem[];
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function GoalMovementModal({
  goal,
  mode,
  accounts,
  onClose,
  onSuccess,
}: GoalMovementModalProps) {
  const matchingAccounts = useMemo(
    () =>
      accounts.filter(
        (a) => !a.isArchived && (!goal || a.currency === goal.currency),
      ),
    [accounts, goal],
  );

  const [amount, setAmount] = useState("");
  const [useAccount, setUseAccount] = useState(true);
  const [accountId, setAccountId] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!goal) return;
    setError(null);
    setAmount(mode === "spend" ? String(goal.currentAmount) : "");
    setNotes("");
    setUseAccount(matchingAccounts.length > 0);
    setAccountId(matchingAccounts[0]?.id ?? "");
  }, [goal, mode, matchingAccounts]);

  if (!goal) return null;

  const numAmount = Number(amount);
  const validAmount = Number.isFinite(numAmount) && numAmount > 0 ? numAmount : 0;
  const saved = goal.currentAmount;
  const surplus =
    mode === "spend" && validAmount > 0 && validAmount < saved
      ? Number((saved - validAmount).toFixed(2))
      : 0;
  const shortfall =
    mode === "spend" && validAmount > saved
      ? Number((validAmount - saved).toFixed(2))
      : 0;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!goal) return;
    setError(null);

    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setError("Ingresa un monto mayor a 0.");
      return;
    }

    if (mode === "spend" && shortfall > 0 && !accountId) {
      setError(
        `El costo supera lo ahorrado por ${formatMoney(shortfall, goal.currency)}. Selecciona la cuenta para cubrir la diferencia.`,
      );
      return;
    }

    setSubmitting(true);
    try {
      if (mode === "contribute") {
        await apiFetch(`/goals/${goal.id}/contribute`, {
          method: "POST",
          body: JSON.stringify({
            amount: Number(numAmount.toFixed(2)),
            deductFromAccount: useAccount,
            ...(useAccount && accountId ? { accountId } : {}),
            ...(notes.trim() ? { notes: notes.trim() } : {}),
          }),
        });
        onSuccess(
          `¡Aportaste ${formatMoney(numAmount, goal.currency)} a "${goal.name}"!`,
        );
      } else if (mode === "withdraw") {
        await apiFetch(`/goals/${goal.id}/withdraw`, {
          method: "POST",
          body: JSON.stringify({
            amount: Number(numAmount.toFixed(2)),
            ...(useAccount && accountId ? { accountId } : {}),
            ...(notes.trim() ? { notes: notes.trim() } : {}),
          }),
        });
        onSuccess(
          `Retiraste ${formatMoney(numAmount, goal.currency)} de "${goal.name}".`,
        );
      } else {
        const res = await apiFetch<{
          savedUsed: number;
          actualAmount: number;
          surplusReturned: number;
          shortfallPaid: number;
        }>(`/goals/${goal.id}/spend`, {
          method: "POST",
          body: JSON.stringify({
            actualAmount: Number(numAmount.toFixed(2)),
            ...((surplus > 0 && useAccount && accountId) ||
            (shortfall > 0 && accountId)
              ? { accountId }
              : {}),
            ...(notes.trim() ? { notes: notes.trim() } : {}),
          }),
        });

        let msg = `¡Felicidades! Meta "${goal.name}" comprada por ${formatMoney(res.actualAmount, goal.currency)}.`;
        if (res.surplusReturned > 0) {
          msg += ` Sobrante de ${formatMoney(res.surplusReturned, goal.currency)} devuelto a tu cuenta.`;
        } else if (res.shortfallPaid > 0) {
          msg += ` Diferencia de ${formatMoney(res.shortfallPaid, goal.currency)} cubierta desde tu cuenta.`;
        }
        onSuccess(msg);
      }
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo realizar la operación.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-800 bg-[#121826] p-5 shadow-2xl sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-white">
              {mode === "spend" && (
                <ShoppingBag className="h-5 w-5 text-emerald-400" />
              )}
              {mode === "contribute"
                ? "Aportar ahorro a tu meta"
                : mode === "withdraw"
                  ? "Retirar ahorro a cuenta"
                  : "Usar ahorro / Comprar meta"}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              {goal.name} · Ahorrado disponible:{" "}
              <span className="font-semibold text-emerald-400">
                {formatMoney(goal.currentAmount, goal.currency)}
              </span>{" "}
              / {formatMoney(goal.targetAmount, goal.currency)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "contribute" && goal.remainingAmount > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {goal.requiredPerDay > 0 && (
                <button
                  type="button"
                  onClick={() => setAmount(String(goal.requiredPerDay))}
                  className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-emerald-500/60"
                >
                  Cuota hoy ({formatMoney(goal.requiredPerDay, goal.currency)})
                </button>
              )}
              {goal.requiredPerWeek > 0 && (
                <button
                  type="button"
                  onClick={() => setAmount(String(goal.requiredPerWeek))}
                  className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-emerald-500/60"
                >
                  Cuota semana (
                  {formatMoney(goal.requiredPerWeek, goal.currency)})
                </button>
              )}
              <button
                type="button"
                onClick={() => setAmount(String(goal.remainingAmount))}
                className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/20"
              >
                Completar ({formatMoney(goal.remainingAmount, goal.currency)})
              </button>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              {mode === "spend"
                ? `¿Cuánto costó realmente tu compra? (${goal.currency === "USD" ? "USD" : "Bs"})`
                : `Monto (${goal.currency === "USD" ? "USD" : "Bs"})`}
            </label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              autoFocus
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="Ej. 100.00"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-base font-bold text-white outline-none focus:border-emerald-500"
            />
          </div>

          {/* Smart Live Breakdown for Spend Goal mode */}
          {mode === "spend" && validAmount > 0 && (
            <>
              {surplus === 0 && shortfall === 0 && (
                <div className="flex items-start gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  <span>
                    Usarás exactamente los{" "}
                    <strong>{formatMoney(saved, goal.currency)}</strong>{" "}
                    ahorrados en esta meta. No se descuenta nada extra de tus
                    cuentas y la meta quedará cerrada como{" "}
                    <strong>Lograda y comprada</strong>.
                  </span>
                </div>
              )}

              {surplus > 0 && (
                <div className="space-y-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5">
                  <p className="text-xs font-semibold text-emerald-200">
                    ¡Te salió más barato! Te sobran{" "}
                    <span className="font-extrabold text-emerald-400">
                      +{formatMoney(surplus, goal.currency)}
                    </span>
                  </p>
                  {matchingAccounts.length > 0 && (
                    <>
                      <label className="flex cursor-pointer items-start gap-2 text-xs text-slate-200">
                        <input
                          type="checkbox"
                          checked={useAccount}
                          onChange={(e) => setUseAccount(e.target.checked)}
                          className="mt-0.5 h-4 w-4 accent-emerald-500"
                        />
                        <span>Devolver el sobrante a una de mis cuentas</span>
                      </label>
                      {useAccount && (
                        <select
                          value={accountId}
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
                      )}
                    </>
                  )}
                </div>
              )}

              {shortfall > 0 && (
                <div className="space-y-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5">
                  <p className="flex items-start gap-2 text-xs font-semibold text-amber-200">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                    <span>
                      Usaremos tus{" "}
                      <strong>{formatMoney(saved, goal.currency)}</strong>{" "}
                      ahorrados y descontaremos solo la diferencia de{" "}
                      <strong>{formatMoney(shortfall, goal.currency)}</strong>{" "}
                      desde tu cuenta:
                    </span>
                  </p>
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
              )}
            </>
          )}

          {mode !== "spend" && matchingAccounts.length > 0 && (
            <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
              <label className="flex cursor-pointer items-start gap-2.5 text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={useAccount}
                  onChange={(e) => setUseAccount(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-emerald-500"
                />
                <span>
                  {mode === "contribute"
                    ? "Apartar descontando de una cuenta (para no gastarlo por error)"
                    : "Devolver este dinero a una de mis cuentas"}
                </span>
              </label>

              {useAccount && (
                <select
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                >
                  {matchingAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({formatMoney(acc.currentBalance, acc.currency)})
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Nota (opcional)
            </label>
            <input
              type="text"
              maxLength={160}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                mode === "contribute"
                  ? "Ej. Ahorro de ventas de la semana"
                  : mode === "spend"
                    ? "Ej. Comprado en tienda oficial con garantía"
                    : "Ej. Emergencia / cambio de planes"
              }
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-500"
            />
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
              className={`rounded-lg px-5 py-2 text-sm font-semibold disabled:opacity-50 ${
                mode === "withdraw"
                  ? "bg-amber-400 text-slate-950 hover:bg-amber-300"
                  : "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
              }`}
            >
              {submitting
                ? "Procesando..."
                : mode === "contribute"
                  ? "Confirmar ahorro"
                  : mode === "spend"
                    ? "Confirmar compra"
                    : "Retirar a cuenta"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
