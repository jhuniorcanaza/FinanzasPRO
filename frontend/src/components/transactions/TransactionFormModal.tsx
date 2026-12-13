"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import type {
  AccountItem,
  CategoryItem,
  TransactionItem,
} from "@/types/finance";
import { CategoryIcon } from "./CategoryIcon";

interface TransactionFormModalProps {
  open: boolean;
  initialType?: "INCOME" | "EXPENSE";
  initialCategoryId?: string | null;
  transactionToEdit?: TransactionItem | null;
  accounts: AccountItem[];
  categories: CategoryItem[];
  onClose: () => void;
  onSaved: (message: string) => void;
}

function toLocalDateTimeInput(iso?: string): string {
  const date = iso ? new Date(iso) : new Date();
  const tzOffsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - tzOffsetMs).toISOString().slice(0, 16);
}

export function TransactionFormModal({
  open,
  initialType = "EXPENSE",
  initialCategoryId = null,
  transactionToEdit = null,
  accounts,
  categories,
  onClose,
  onSaved,
}: TransactionFormModalProps) {
  const isEditing = Boolean(transactionToEdit);
  const activeAccounts = useMemo(
    () => accounts.filter((a) => !a.isArchived),
    [accounts],
  );

  const [type, setType] = useState<"INCOME" | "EXPENSE">(initialType);
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState("");
  const [categoryId, setCategoryId] = useState<string>("");
  const [description, setDescription] = useState("");
  const [notes, setNotes] = useState("");
  const [dateValue, setDateValue] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (transactionToEdit) {
      setType(transactionToEdit.type === "INCOME" ? "INCOME" : "EXPENSE");
      setAmount(String(transactionToEdit.amount));
      setAccountId(transactionToEdit.accountId);
      setCategoryId(transactionToEdit.categoryId ?? "");
      setDescription(transactionToEdit.description);
      setNotes(transactionToEdit.notes ?? "");
      setDateValue(toLocalDateTimeInput(transactionToEdit.date));
    } else {
      setType(initialType);
      setAmount("");
      setAccountId(activeAccounts[0]?.id ?? "");
      setCategoryId(initialCategoryId ?? "");
      setDescription("");
      setNotes("");
      setDateValue(toLocalDateTimeInput());
    }
  }, [open, transactionToEdit, initialType, initialCategoryId, activeAccounts]);

  const filteredCategories = useMemo(
    () => categories.filter((c) => c.type === type),
    [categories, type],
  );

  const selectedAccount = activeAccounts.find((a) => a.id === accountId);
  const selectedCategory = filteredCategories.find((c) => c.id === categoryId);
  const numericAmount = Number(amount);
  const hasValidAmount = Number.isFinite(numericAmount) && numericAmount > 0;

  const availableBalanceForValidation = useMemo(() => {
    if (!selectedAccount) return 0;
    if (
      isEditing &&
      transactionToEdit &&
      transactionToEdit.accountId === selectedAccount.id
    ) {
      const oldImpact =
        transactionToEdit.type === "INCOME"
          ? transactionToEdit.amount
          : -transactionToEdit.amount;
      return selectedAccount.currentBalance - oldImpact;
    }
    return selectedAccount.currentBalance;
  }, [selectedAccount, isEditing, transactionToEdit]);

  const insufficientBalance =
    type === "EXPENSE" &&
    Boolean(selectedAccount) &&
    selectedAccount!.type !== "CREDIT_CARD" &&
    hasValidAmount &&
    numericAmount > availableBalanceForValidation;

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!accountId) {
      setError("Primero crea o selecciona una cuenta.");
      return;
    }
    if (!hasValidAmount) {
      setError("Ingresa un monto mayor a 0.");
      return;
    }
    if (insufficientBalance && selectedAccount) {
      setError(
        `Saldo insuficiente en ${selectedAccount.name}. Disponible: ${formatMoney(availableBalanceForValidation, selectedAccount.currency)}.`,
      );
      return;
    }

    setSubmitting(true);
    try {
      const isoDate = dateValue ? new Date(dateValue).toISOString() : undefined;
      if (isEditing && transactionToEdit) {
        await apiFetch(`/transactions/${transactionToEdit.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            type,
            amount: Number(numericAmount.toFixed(2)),
            accountId,
            categoryId: categoryId || null,
            description:
              description.trim() ||
              selectedCategory?.name ||
              (type === "INCOME" ? "Ingreso" : "Gasto"),
            notes: notes.trim() || null,
            ...(isoDate ? { date: isoDate } : {}),
          }),
        });
        onSaved("Movimiento actualizado y saldos recalculados.");
      } else {
        await apiFetch("/transactions", {
          method: "POST",
          body: JSON.stringify({
            type,
            amount: Number(numericAmount.toFixed(2)),
            accountId,
            ...(categoryId ? { categoryId } : {}),
            ...(description.trim() ? { description: description.trim() } : {}),
            ...(notes.trim() ? { notes: notes.trim() } : {}),
            ...(isoDate ? { date: isoDate } : {}),
          }),
        });
        onSaved(
          type === "INCOME"
            ? `Ingreso de ${formatMoney(numericAmount, selectedAccount?.currency)} registrado.`
            : `Gasto de ${formatMoney(numericAmount, selectedAccount?.currency)} registrado.`,
        );
      }
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo guardar el movimiento.",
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
            <h2 className="text-lg font-bold text-white">
              {isEditing ? "Editar movimiento" : "Registrar movimiento"}
            </h2>
            <p className="text-xs text-slate-400">
              Se descuenta o suma automáticamente en la cuenta elegida.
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

        {/* Type Toggle */}
        <div className="mb-5 grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-slate-950 p-1">
          <button
            type="button"
            onClick={() => {
              setType("EXPENSE");
              setCategoryId("");
            }}
            className={`flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-semibold transition ${
              type === "EXPENSE"
                ? "bg-rose-500 text-white"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <ArrowUpRight className="h-4 w-4" />
            Gasto / Egreso
          </button>
          <button
            type="button"
            onClick={() => {
              setType("INCOME");
              setCategoryId("");
            }}
            className={`flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-semibold transition ${
              type === "INCOME"
                ? "bg-emerald-500 text-slate-950"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <ArrowDownLeft className="h-4 w-4" />
            Ingreso
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Monto ({selectedAccount?.currency === "USD" ? "USD" : "Bs"})
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                autoFocus
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Ej. 15.00"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-base font-bold text-white outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Cuenta / Banco
              </label>
              <select
                value={accountId}
                required
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
              >
                {activeAccounts.length === 0 ? (
                  <option value="">Sin cuentas activas</option>
                ) : (
                  activeAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({formatMoney(acc.currentBalance, acc.currency)}
                      )
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          {insufficientBalance && selectedAccount && (
            <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              Saldo insuficiente en {selectedAccount.name}. Disponible:{" "}
              {formatMoney(
                availableBalanceForValidation,
                selectedAccount.currency,
              )}
              .
            </p>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Categoría
            </label>
            <div className="flex flex-wrap gap-2">
              {filteredCategories.map((cat) => {
                const selected = categoryId === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryId(selected ? "" : cat.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                      selected
                        ? "border-white bg-slate-800 text-white"
                        : "border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-600"
                    }`}
                  >
                    <span style={{ color: cat.color }}>
                      <CategoryIcon icon={cat.icon} className="h-3.5 w-3.5" />
                    </span>
                    {cat.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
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
                  selectedCategory
                    ? `Por defecto: "${selectedCategory.name}"`
                    : type === "INCOME"
                      ? "Ej. Pago quincena / trabajo extra"
                      : "Ej. Micro al centro / almuerzo"
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Fecha y hora
              </label>
              <input
                type="datetime-local"
                value={dateValue}
                onChange={(e) => setDateValue(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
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
              placeholder="Ej. Pagado con QR / detalle extra"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-500"
            />
          </div>

          {error && (
            <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-300">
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
              disabled={
                submitting || insufficientBalance || activeAccounts.length === 0
              }
              className={`rounded-lg px-5 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                type === "EXPENSE"
                  ? "bg-rose-500 text-white hover:bg-rose-400"
                  : "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
              }`}
            >
              {submitting
                ? "Guardando..."
                : isEditing
                  ? "Guardar cambios"
                  : type === "EXPENSE"
                    ? "Registrar gasto"
                    : "Registrar ingreso"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
