"use client";

import { FormEvent, useMemo, useState } from "react";
import {
  CheckCircle2,
  Info,
  RotateCcw,
  ShoppingBag,
  Wallet,
  X,
} from "lucide-react";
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

type WithdrawDestination = "origin" | "specific" | "none";

export function GoalMovementModal(props: GoalMovementModalProps) {
  if (!props.goal) return null;
  return (
    <GoalMovementModalInner
      key={`${props.goal.id}-${props.mode}`}
      goal={props.goal}
      mode={props.mode}
      accounts={props.accounts}
      onClose={props.onClose}
      onSuccess={props.onSuccess}
    />
  );
}

function GoalMovementModalInner({
  goal,
  mode,
  accounts,
  onClose,
  onSuccess,
}: {
  goal: GoalItem;
  mode: "contribute" | "withdraw" | "spend";
  accounts: AccountItem[];
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const matchingAccounts = useMemo(
    () =>
      accounts.filter((a) => !a.isArchived && a.currency === goal.currency),
    [accounts, goal.currency],
  );

  const sourceBreakdown = useMemo(
    () => goal.sourceBreakdown ?? [],
    [goal.sourceBreakdown],
  );
  const externalSaved = goal.externalSavedAmount ?? 0;
  const hasOriginAccounts = sourceBreakdown.length > 0;
  const fromAccountsTotal = useMemo(
    () =>
      Number(
        sourceBreakdown.reduce((sum, item) => sum + item.amount, 0).toFixed(2),
      ),
    [sourceBreakdown],
  );

  // Smart default account: prefer the account that funded most of this goal
  // (never silently default to BCP if the user saved from Efectivo!)
  const defaultAccountId = useMemo(() => {
    if (
      goal.primaryAccountId &&
      matchingAccounts.some((a) => a.id === goal.primaryAccountId)
    ) {
      return goal.primaryAccountId;
    }
    return matchingAccounts[0]?.id ?? "";
  }, [goal.primaryAccountId, matchingAccounts]);

  const [amount, setAmount] = useState(() =>
    mode === "spend" ? String(goal.currentAmount) : "",
  );
  const [useAccount, setUseAccount] = useState(
    () => matchingAccounts.length > 0,
  );
  const [withdrawDest, setWithdrawDest] = useState<WithdrawDestination>(() => {
    if (hasOriginAccounts) return "origin";
    if (matchingAccounts.length > 0) return "specific";
    return "none";
  });
  const [accountId, setAccountId] = useState(() => defaultAccountId);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const numAmount = Number(amount);
  const validAmount =
    Number.isFinite(numAmount) && numAmount > 0 ? numAmount : 0;
  const saved = goal.currentAmount;
  const surplus =
    mode === "spend" && validAmount > 0 && validAmount < saved
      ? Number((saved - validAmount).toFixed(2))
      : 0;
  const shortfall =
    mode === "spend" && validAmount > saved
      ? Number((validAmount - saved).toFixed(2))
      : 0;

  // Live preview of proportional origin return when withdrawing to origin accounts
  const originReturnPreview = useMemo(() => {
    if (mode !== "withdraw" || withdrawDest !== "origin" || validAmount <= 0) {
      return [];
    }
    const capped = Math.min(validAmount, saved);
    const toDistribute = Number(
      Math.min(capped, fromAccountsTotal).toFixed(2),
    );
    if (toDistribute <= 0 || sourceBreakdown.length === 0) return [];

    if (toDistribute >= fromAccountsTotal) {
      return sourceBreakdown.map((entry) => ({
        accountId: entry.accountId,
        accountName: entry.accountName,
        color: entry.color,
        amount: entry.amount,
      }));
    }

    let allocated = 0;
    return sourceBreakdown
      .map((entry, idx) => {
        const share =
          idx === sourceBreakdown.length - 1
            ? Number(Math.max(0, toDistribute - allocated).toFixed(2))
            : Number(
                ((entry.amount / fromAccountsTotal) * toDistribute).toFixed(2),
              );
        allocated = Number((allocated + share).toFixed(2));
        return {
          accountId: entry.accountId,
          accountName: entry.accountName,
          color: entry.color,
          amount: share,
        };
      })
      .filter((item) => item.amount > 0);
  }, [mode, withdrawDest, validAmount, saved, fromAccountsTotal, sourceBreakdown]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setError("Ingresa un monto mayor a 0.");
      return;
    }

    if (mode === "withdraw" && numAmount > saved) {
      setError(
        `Solo tienes ${formatMoney(saved, goal.currency)} ahorrados disponibles para retirar.`,
      );
      return;
    }

    if (mode === "withdraw" && withdrawDest === "specific" && !accountId) {
      setError("Selecciona la cuenta destino para el retiro.");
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
            ...(withdrawDest === "origin"
              ? { returnToOrigin: true }
              : withdrawDest === "specific" && accountId
                ? { accountId }
                : {}),
            ...(notes.trim() ? { notes: notes.trim() } : {}),
          }),
        });
        onSuccess(
          withdrawDest === "origin"
            ? `Retiraste ${formatMoney(numAmount, goal.currency)} de "${goal.name}" devuelto a su(s) cuenta(s) de origen.`
            : `Retiraste ${formatMoney(numAmount, goal.currency)} de "${goal.name}".`,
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

  function renderAccountChips(selectedId: string, onPick: (id: string) => void) {
    return (
      <div className="grid grid-cols-2 gap-2">
        {matchingAccounts.map((acc) => {
          const active = selectedId === acc.id;
          return (
            <button
              key={acc.id}
              type="button"
              onClick={() => onPick(acc.id)}
              className={`flex flex-col items-start rounded-xl border px-3 py-2 text-left transition ${
                active
                  ? "border-emerald-500 bg-emerald-500/15"
                  : "border-slate-700 bg-slate-950 hover:border-slate-500"
              }`}
            >
              <span className="flex w-full items-center gap-1.5 text-xs font-semibold text-white">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: acc.color }}
                />
                <span className="truncate">{acc.name}</span>
              </span>
              <span className="mt-0.5 text-[11px] text-slate-400">
                {formatMoney(acc.currentBalance, acc.currency)}
              </span>
            </button>
          );
        })}
      </div>
    );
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

        {/* Transparent Savings Origin Strip (always visible in withdraw & spend modes) */}
        {(mode === "withdraw" || mode === "spend") &&
          (hasOriginAccounts || externalSaved > 0) && (
            <div className="mb-4 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs">
              <p className="flex items-center gap-1.5 font-semibold text-slate-200">
                <Wallet className="h-3.5 w-3.5 text-sky-400" />
                Origen de tu ahorro apartado:
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {sourceBreakdown.map((item) => (
                  <span
                    key={item.accountId}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-200"
                  >
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: item.color }}
                    />
                    {item.accountName}:{" "}
                    <strong className="text-white">
                      {formatMoney(item.amount, goal.currency)}
                    </strong>
                  </span>
                ))}
                {externalSaved > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-300">
                    Externo / alcancía:{" "}
                    <strong className="text-white">
                      {formatMoney(externalSaved, goal.currency)}
                    </strong>
                  </span>
                )}
              </div>
            </div>
          )}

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

          {mode === "withdraw" && saved > 0 && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setAmount(String(saved))}
                className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-300 hover:bg-amber-500/20"
              >
                Retirar todo ({formatMoney(saved, goal.currency)})
              </button>
            </div>
          )}

          {mode === "spend" && goal.targetAmount !== saved && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setAmount(String(saved))}
                className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-emerald-500/60"
              >
                Lo ahorrado ({formatMoney(saved, goal.currency)})
              </button>
              <button
                type="button"
                onClick={() => setAmount(String(goal.targetAmount))}
                className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/20"
              >
                Monto meta ({formatMoney(goal.targetAmount, goal.currency)})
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
              max={mode === "withdraw" ? saved : undefined}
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
                    <strong>{formatMoney(saved, goal.currency)}</strong> que ya
                    apartaste. Como ese dinero{" "}
                    <strong>ya fue descontado cuando ahorraste</strong>, no se
                    vuelve a descontar de ninguna cuenta y la meta se cierra
                    como <strong>Lograda y comprada</strong>.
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
                        <div className="space-y-1.5">
                          <p className="text-[11px] font-medium text-slate-300">
                            Elige en qué cuenta entra el vuelto:
                          </p>
                          {renderAccountChips(accountId, setAccountId)}
                        </div>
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
                      apartados y descontaremos{" "}
                      <strong>solo la diferencia</strong> de{" "}
                      <strong>{formatMoney(shortfall, goal.currency)}</strong>{" "}
                      desde la cuenta que elijas:
                    </span>
                  </p>
                  {renderAccountChips(accountId, setAccountId)}
                </div>
              )}
            </>
          )}

          {/* Contribute account picker */}
          {mode === "contribute" && matchingAccounts.length > 0 && (
            <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
              <label className="flex cursor-pointer items-start gap-2.5 text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={useAccount}
                  onChange={(e) => setUseAccount(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-emerald-500"
                />
                <span>
                  Apartar descontando de una cuenta (para no gastarlo por error)
                </span>
              </label>

              {useAccount && renderAccountChips(accountId, setAccountId)}
            </div>
          )}

          {/* Smart Withdraw destination options */}
          {mode === "withdraw" && (
            <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
              <p className="text-xs font-semibold text-white">
                ¿A dónde devolver este dinero?
              </p>

              <div className="space-y-2">
                {hasOriginAccounts && (
                  <button
                    type="button"
                    onClick={() => setWithdrawDest("origin")}
                    className={`w-full rounded-xl border p-3 text-left transition ${
                      withdrawDest === "origin"
                        ? "border-emerald-500 bg-emerald-500/15"
                        : "border-slate-700 bg-slate-900/70 hover:border-slate-500"
                    }`}
                  >
                    <p className="flex items-center gap-1.5 text-xs font-bold text-white">
                      <RotateCcw className="h-3.5 w-3.5 text-emerald-400" />
                      Devolver a{" "}
                      {sourceBreakdown.length > 1
                        ? "sus cuentas originales (recomendado)"
                        : `${sourceBreakdown[0].accountName} (cuenta original)`}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Mantiene cuadrados tus saldos reales sin mezclar efectivo
                      con banco.
                    </p>
                    {withdrawDest === "origin" &&
                      originReturnPreview.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {originReturnPreview.map((p) => (
                            <span
                              key={p.accountId}
                              className="inline-flex items-center gap-1 rounded-md bg-slate-950/90 px-2 py-0.5 text-[11px] font-semibold text-emerald-300"
                            >
                              +{formatMoney(p.amount, goal.currency)} →{" "}
                              {p.accountName}
                            </span>
                          ))}
                        </div>
                      )}
                  </button>
                )}

                {matchingAccounts.length > 0 && (
                  <div
                    className={`rounded-xl border p-3 transition ${
                      withdrawDest === "specific"
                        ? "border-emerald-500 bg-emerald-500/10"
                        : "border-slate-700 bg-slate-900/70"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setWithdrawDest("specific")}
                      className="w-full text-left"
                    >
                      <p className="text-xs font-bold text-white">
                        Devolver todo a una cuenta específica
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        Elige manualmente en qué banco o efectivo entra el
                        monto.
                      </p>
                    </button>
                    {withdrawDest === "specific" && (
                      <div className="mt-2.5">
                        {renderAccountChips(accountId, setAccountId)}
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setWithdrawDest("none")}
                  className={`w-full rounded-xl border p-2.5 text-left transition ${
                    withdrawDest === "none"
                      ? "border-amber-500 bg-amber-500/15"
                      : "border-slate-800 bg-slate-900/40 hover:border-slate-600"
                  }`}
                >
                  <p className="text-xs font-semibold text-slate-200">
                    Solo descontar del objetivo (sin tocar cuentas)
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Úsalo únicamente si este ahorro era externo / alcancía.
                  </p>
                </button>
              </div>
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
                    : "Confirmar retiro"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
