"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link2, Loader2, Plus, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatDateTime, formatMoney } from "@/lib/format";
import type {
  AccountItem,
  ResaleItem,
  TransactionItem,
  TransactionsResponse,
} from "@/types/finance";

interface ExtraCostModalProps {
  item: ResaleItem | null;
  accounts: AccountItem[];
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function ExtraCostModal({
  item,
  accounts,
  onClose,
  onSaved,
}: ExtraCostModalProps) {
  const [tab, setTab] = useState<"new" | "link">("new");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState("");
  const [notes, setNotes] = useState("");
  const [recentExpenses, setRecentExpenses] = useState<TransactionItem[]>([]);
  const [loadingExpenses, setLoadingExpenses] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const matchingAccounts = useMemo(
    () =>
      accounts.filter(
        (a) => !a.isArchived && (!item || a.currency === item.currency),
      ),
    [accounts, item],
  );

  useEffect(() => {
    if (!item) return;
    setError(null);
    setTab("new");
    setDescription("");
    setAmount("");
    setNotes("");
    const cashAcc =
      matchingAccounts.find((a) => a.type === "CASH") ?? matchingAccounts[0];
    setAccountId(cashAcc?.id ?? "");
  }, [item, matchingAccounts]);

  useEffect(() => {
    if (!item || tab !== "link") return;
    let active = true;
    setLoadingExpenses(true);
    apiFetch<TransactionsResponse>(
      `/transactions?period=month&scope=PERSONAL&type=EXPENSE&currency=${item.currency}&limit=25`,
    )
      .then((res) => {
        if (active) setRecentExpenses(res.items);
      })
      .catch(() => {
        if (active) setRecentExpenses([]);
      })
      .finally(() => {
        if (active) setLoadingExpenses(false);
      });
    return () => {
      active = false;
    };
  }, [item, tab]);

  if (!item) return null;

  async function handleNewCost(e: FormEvent) {
    e.preventDefault();
    if (!item) return;
    setError(null);

    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) {
      setError("Ingresa un monto válido mayor a 0.");
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch(`/resale/${item.id}/extra-costs`, {
        method: "POST",
        body: JSON.stringify({
          description: description.trim() || "Costo extra",
          amount: Number(num.toFixed(2)),
          accountId,
          ...(notes.trim() ? { notes: notes.trim() } : {}),
        }),
      });
      onSaved(
        `Costo extra de ${formatMoney(num, item.currency)} sumado a "${item.name}".`,
      );
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo agregar el costo.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLinkExpense(tx: TransactionItem) {
    if (!item) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch(`/resale/${item.id}/link-expense`, {
        method: "POST",
        body: JSON.stringify({ transactionId: tx.id }),
      });
      onSaved(
        `Gasto "${tx.description}" (${formatMoney(tx.amount, tx.currency)}) vinculado a "${item.name}" sin duplicar descuento.`,
      );
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo vincular el gasto.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-800 bg-[#121826] p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-white">
              Agregar costo al producto
            </h2>
            <p className="text-xs text-slate-400">
              {item.name} · Costo actual:{" "}
              <span className="font-semibold text-amber-300">
                {formatMoney(item.totalInvested, item.currency)}
              </span>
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

        <div className="mb-4 grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-slate-950 p-1">
          <button
            type="button"
            onClick={() => setTab("new")}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold ${
              tab === "new"
                ? "bg-emerald-500 text-slate-950"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            Nuevo gasto extra
          </button>
          <button
            type="button"
            onClick={() => setTab("link")}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold ${
              tab === "link"
                ? "bg-sky-500 text-slate-950"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Link2 className="h-3.5 w-3.5" />
            Vincular gasto ya anotado
          </button>
        </div>

        {tab === "new" ? (
          <form onSubmit={handleNewCost} className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {[
                "Pasajes recogida",
                "Pasajes entrega",
                "Cargador / cable",
                "Reparación / limpieza",
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setDescription(preset)}
                  className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300 hover:border-emerald-500/60 hover:text-white"
                >
                  {preset}
                </button>
              ))}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Descripción del costo
              </label>
              <input
                type="text"
                required
                maxLength={140}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ej. Pasajes en micro / Cargador original"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-500"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Monto ({item.currency === "USD" ? "USD" : "Bs"})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="10.00"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm font-bold text-white outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Cuenta usada
                </label>
                <select
                  value={accountId}
                  required
                  onChange={(e) => setAccountId(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                >
                  {matchingAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({formatMoney(acc.currentBalance, acc.currency)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Nota (opcional)
              </label>
              <input
                type="text"
                maxLength={300}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Detalle adicional"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-500"
              />
            </div>

            {error && (
              <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {error}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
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
                {submitting ? "Guardando..." : "Sumar costo"}
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-slate-400">
              Si ya anotaste el pasaje como gasto normal (ej. en el micro),
              vincúlalo aquí: pasa a costo de{" "}
              <span className="font-semibold text-white">{item.name}</span> y se
              quita de tus gastos personales sin descontar tu cuenta dos veces.
            </p>

            {error && (
              <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {error}
              </p>
            )}

            {loadingExpenses ? (
              <div className="flex items-center justify-center py-8 text-xs text-slate-400">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Buscando gastos recientes...
              </div>
            ) : recentExpenses.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-800 py-8 text-center text-xs text-slate-400">
                No tienes gastos personales recientes en {item.currency} para
                vincular.
              </div>
            ) : (
              <div className="divide-y divide-slate-800/80 rounded-xl border border-slate-800 bg-slate-950/60">
                {recentExpenses.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-white">
                        {tx.description}
                      </p>
                      <p className="truncate text-[11px] text-slate-400">
                        {tx.account.name} · {formatDateTime(tx.date)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2.5">
                      <span className="text-xs font-bold text-rose-400">
                        {formatMoney(tx.amount, tx.currency)}
                      </span>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleLinkExpense(tx)}
                        className="rounded-lg bg-sky-500 px-3 py-1 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                      >
                        Vincular
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
