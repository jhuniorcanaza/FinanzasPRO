"use client";

import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Camera,
  Check,
  FileText,
  Flame,
  Loader2,
  Plus,
  Receipt,
  Trash2,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import {
  deleteReceiptPhoto,
  getReceiptSignedUrl,
  isPdfReceiptPath,
  joinReceiptPaths,
  parseReceiptPaths,
  uploadReceiptPhoto,
} from "@/lib/storage";
import type {
  AccountItem,
  BudgetAlertInfo,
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

function pickSmartDefaultAccountId(
  activeAccounts: AccountItem[],
  txType: "INCOME" | "EXPENSE",
): string {
  if (activeAccounts.length === 0) return "";
  try {
    const key =
      txType === "INCOME" ? "fp_last_income_acc" : "fp_last_expense_acc";
    const saved = window.localStorage.getItem(key);
    if (saved && activeAccounts.some((a) => a.id === saved)) {
      return saved;
    }
  } catch {}
  if (txType === "EXPENSE") {
    const cash = activeAccounts.find(
      (a) => a.type === "CASH" && !a.isBusinessCapital,
    );
    if (cash) return cash.id;
  }
  const personal = activeAccounts.find((a) => !a.isBusinessCapital);
  return personal?.id ?? activeAccounts[0].id;
}

export function TransactionFormModal(props: TransactionFormModalProps) {
  if (!props.open) return null;
  const instanceKey = props.transactionToEdit
    ? `edit-${props.transactionToEdit.id}`
    : `new-${props.initialType ?? "EXPENSE"}-${props.initialCategoryId ?? ""}`;
  return <TransactionFormModalInner key={instanceKey} {...props} />;
}

function TransactionFormModalInner({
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

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [type, setType] = useState<"INCOME" | "EXPENSE">(() =>
    transactionToEdit
      ? transactionToEdit.type === "INCOME"
        ? "INCOME"
        : "EXPENSE"
      : initialType,
  );
  const [amount, setAmount] = useState(() =>
    transactionToEdit ? String(transactionToEdit.amount) : "",
  );
  const [accountId, setAccountId] = useState(() =>
    transactionToEdit
      ? transactionToEdit.accountId ||
        transactionToEdit.account?.id ||
        activeAccounts[0]?.id ||
        ""
      : pickSmartDefaultAccountId(activeAccounts, initialType),
  );
  const [categoryId, setCategoryId] = useState<string>(() =>
    transactionToEdit
      ? transactionToEdit.categoryId ?? transactionToEdit.category?.id ?? ""
      : initialCategoryId ?? "",
  );
  const [description, setDescription] = useState(() =>
    transactionToEdit ? transactionToEdit.description ?? "" : "",
  );
  const [notes, setNotes] = useState(() =>
    transactionToEdit ? transactionToEdit.notes ?? "" : "",
  );
  const [dateValue, setDateValue] = useState(() =>
    transactionToEdit
      ? toLocalDateTimeInput(transactionToEdit.date)
      : toLocalDateTimeInput(),
  );

  // Receipt / QR / PDF attachments state (supports Image, PDF, or both — up to 3 files)
  const [receiptPaths, setReceiptPaths] = useState<string[]>(() =>
    transactionToEdit ? parseReceiptPaths(transactionToEdit.receiptUrl) : [],
  );
  const [receiptPreviews, setReceiptPreviews] = useState<
    Record<string, string>
  >({});
  const [uploadingReceipt, setUploadingReceipt] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load signed previews for existing image attachments without ever resetting form fields
  useEffect(() => {
    let active = true;
    const initialPaths = transactionToEdit
      ? parseReceiptPaths(transactionToEdit.receiptUrl)
      : [];
    for (const p of initialPaths) {
      if (!isPdfReceiptPath(p)) {
        getReceiptSignedUrl(p).then((signed) => {
          if (active && signed) {
            setReceiptPreviews((prev) => ({ ...prev, [p]: signed }));
          }
        });
      }
    }
    return () => {
      active = false;
    };
  }, [transactionToEdit]);

  // If accounts finished loading slightly after mount when creating a new movement, pick smart default
  useEffect(() => {
    if (!accountId && activeAccounts.length > 0) {
      setAccountId(pickSmartDefaultAccountId(activeAccounts, type));
    }
  }, [accountId, activeAccounts, type]);

  const filteredCategories = useMemo(
    () => categories.filter((c) => c.type === type),
    [categories, type],
  );

  const selectedAccount = activeAccounts.find((a) => a.id === accountId);
  const selectedCategory = filteredCategories.find((c) => c.id === categoryId);
  const numericAmount = Number(amount);
  const hasValidAmount = Number.isFinite(numericAmount) && numericAmount > 0;

  // Live budget projection warning while typing
  const projectedBudgetWarning = useMemo(() => {
    if (
      type !== "EXPENSE" ||
      !selectedCategory ||
      !selectedAccount ||
      selectedCategory.monthlyBudget === null ||
      selectedCategory.budgetCurrency !== selectedAccount.currency
    ) {
      return null;
    }

    const baseSpent = selectedCategory.spentThisMonth;
    const sameCatEditAdjustment =
      isEditing &&
      transactionToEdit &&
      transactionToEdit.type === "EXPENSE" &&
      transactionToEdit.categoryId === selectedCategory.id &&
      transactionToEdit.currency === selectedCategory.budgetCurrency
        ? transactionToEdit.amount
        : 0;

    const projected = Math.max(
      0,
      baseSpent - sameCatEditAdjustment + (hasValidAmount ? numericAmount : 0),
    );
    const limit = selectedCategory.monthlyBudget;
    const pct = limit > 0 ? Number(((projected / limit) * 100).toFixed(1)) : 0;

    if (pct < 80) return null;
    return {
      projected,
      limit,
      pct,
      exceeded: pct >= 100,
      currency: selectedCategory.budgetCurrency,
    };
  }, [
    type,
    selectedCategory,
    selectedAccount,
    isEditing,
    transactionToEdit,
    hasValidAmount,
    numericAmount,
  ]);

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

  async function handleReceiptFileChange(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;

    const remainingSlots = 3 - receiptPaths.length;
    if (remainingSlots <= 0) {
      setError("Puedes adjuntar como máximo 3 archivos por movimiento.");
      return;
    }

    setUploadingReceipt(true);
    setError(null);

    try {
      const toUpload = files.slice(0, remainingSlots);
      const uploadedPaths: string[] = [];
      for (const file of toUpload) {
        const uploadedPath = await uploadReceiptPhoto(file);
        uploadedPaths.push(uploadedPath);
        if (!isPdfReceiptPath(uploadedPath)) {
          const signed = await getReceiptSignedUrl(uploadedPath);
          if (signed) {
            setReceiptPreviews((prev) => ({ ...prev, [uploadedPath]: signed }));
          }
        }
      }
      setReceiptPaths((prev) => [...prev, ...uploadedPaths].slice(0, 3));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo subir el comprobante.",
      );
    } finally {
      setUploadingReceipt(false);
    }
  }

  function handleRemoveReceipt(pathToRemove: string) {
    const originalPaths = parseReceiptPaths(transactionToEdit?.receiptUrl);
    if (!originalPaths.includes(pathToRemove)) {
      void deleteReceiptPhoto(pathToRemove);
    }
    setReceiptPaths((prev) => prev.filter((p) => p !== pathToRemove));
  }

  function formatBudgetAlertSuffix(alert?: BudgetAlertInfo | null): string {
    if (!alert) return "";
    const spent = formatMoney(alert.spentThisMonth, alert.currency);
    const limit = formatMoney(alert.monthlyBudget, alert.currency);
    if (alert.status === "EXCEEDED") {
      return ` ⚠️ Presupuesto de ${alert.categoryName} superado (${spent} / ${limit} · ${Math.round(alert.usagePercent)}%).`;
    }
    return ` ⚠️ Presupuesto de ${alert.categoryName} al ${Math.round(alert.usagePercent)}% (${spent} / ${limit}).`;
  }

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
      const serializedReceipts = joinReceiptPaths(receiptPaths);
      const isoDate = dateValue ? new Date(dateValue).toISOString() : undefined;
      if (isEditing && transactionToEdit) {
        const res = await apiFetch<{ budgetAlert?: BudgetAlertInfo | null }>(
          `/transactions/${transactionToEdit.id}`,
          {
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
              receiptUrl: serializedReceipts,
              ...(isoDate ? { date: isoDate } : {}),
            }),
          },
        );
        // Clean up any previously saved receipts that the user removed
        const removedOriginals = parseReceiptPaths(
          transactionToEdit.receiptUrl,
        ).filter((p) => !receiptPaths.includes(p));
        if (removedOriginals.length > 0) {
          void deleteReceiptPhoto(removedOriginals.join("|"));
        }
        onSaved(
          `Movimiento actualizado y saldos recalculados.${formatBudgetAlertSuffix(res?.budgetAlert)}`,
        );
      } else {
        const res = await apiFetch<{ budgetAlert?: BudgetAlertInfo | null }>(
          "/transactions",
          {
            method: "POST",
            body: JSON.stringify({
              type,
              amount: Number(numericAmount.toFixed(2)),
              accountId,
              ...(categoryId ? { categoryId } : {}),
              ...(description.trim() ? { description: description.trim() } : {}),
              ...(notes.trim() ? { notes: notes.trim() } : {}),
              ...(serializedReceipts ? { receiptUrl: serializedReceipts } : {}),
              ...(isoDate ? { date: isoDate } : {}),
            }),
          },
        );
        const baseMsg =
          type === "INCOME"
            ? `Ingreso de ${formatMoney(numericAmount, selectedAccount?.currency)} registrado.`
            : `Gasto de ${formatMoney(numericAmount, selectedAccount?.currency)} registrado.`;
        try {
          window.localStorage.setItem(
            type === "INCOME" ? "fp_last_income_acc" : "fp_last_expense_acc",
            accountId,
          );
        } catch {}
        onSaved(`${baseMsg}${formatBudgetAlertSuffix(res?.budgetAlert)}`);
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-xs sm:p-4">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-800 bg-[#121826] p-5 shadow-2xl sm:p-6">
        <div className="mb-5 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-white">
              {isEditing ? "Editar movimiento" : "Registrar movimiento"}
            </h2>
            <p className="text-xs text-slate-400">
              {isEditing
                ? "Actualiza los datos y recalcularemos el saldo de tu cuenta automáticamente."
                : "Se descuenta o suma automáticamente en la cuenta elegida."}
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
              placeholder="0.00"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-lg font-bold text-white outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              {type === "INCOME" ? "Cuenta donde entra" : "Cuenta con la que pagas"}
            </label>
            {activeAccounts.length === 0 ? (
              <p className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-400">
                Sin cuentas activas
              </p>
            ) : activeAccounts.length <= 6 ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {activeAccounts.map((acc) => {
                  const selected = accountId === acc.id;
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => setAccountId(acc.id)}
                      className={`flex flex-col items-start rounded-xl border px-3 py-2 text-left transition ${
                        selected
                          ? type === "INCOME"
                            ? "border-emerald-500 bg-emerald-500/15"
                            : "border-rose-500 bg-rose-500/15"
                          : "border-slate-800 bg-slate-950 hover:border-slate-600"
                      }`}
                    >
                      <span className="flex w-full items-center gap-1.5 text-xs font-bold text-white">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: acc.color }}
                        />
                        <span className="truncate">{acc.name}</span>
                        {selected && (
                          <Check className="ml-auto h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        )}
                      </span>
                      <span className="mt-0.5 text-[11px] font-medium text-slate-400 tabular-nums">
                        {formatMoney(acc.currentBalance, acc.currency)}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <select
                value={accountId}
                required
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2.5 pr-8 pl-3 text-sm text-white outline-none focus:border-emerald-500"
              >
                {activeAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({formatMoney(acc.currentBalance, acc.currency)})
                  </option>
                ))}
              </select>
            )}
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
                    aria-pressed={selected}
                    onClick={() => setCategoryId(selected ? "" : cat.id)}
                    style={
                      selected
                        ? {
                            borderColor: cat.color,
                            backgroundColor: `${cat.color}22`,
                            boxShadow: `0 0 0 2px ${cat.color}4d`,
                          }
                        : undefined
                    }
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition ${
                      selected
                        ? "font-bold text-slate-100"
                        : "border-slate-800 bg-slate-950 font-medium text-slate-300 hover:border-slate-600"
                    }`}
                  >
                    <span style={{ color: cat.color }}>
                      <CategoryIcon icon={cat.icon} className="h-3.5 w-3.5" />
                    </span>
                    {cat.name}
                    {selected && (
                      <Check
                        className="h-3.5 w-3.5 shrink-0"
                        style={{ color: cat.color }}
                      />
                    )}
                    {cat.monthlyBudget !== null &&
                      cat.budgetStatus !== "OK" &&
                      cat.budgetStatus !== "NONE" && (
                        <span
                          className={`ml-0.5 h-1.5 w-1.5 rounded-full ${
                            cat.budgetStatus === "EXCEEDED"
                              ? "bg-rose-400"
                              : "bg-amber-400"
                          }`}
                        />
                      )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live monthly category budget alert preview */}
          {projectedBudgetWarning && selectedCategory && (
            <div
              className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs ${
                projectedBudgetWarning.exceeded
                  ? "border-rose-500/40 bg-rose-500/10 text-rose-200"
                  : "border-amber-500/40 bg-amber-500/10 text-amber-200"
              }`}
            >
              {projectedBudgetWarning.exceeded ? (
                <Flame className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              )}
              <div>
                <p className="font-semibold">
                  {projectedBudgetWarning.exceeded
                    ? `Superarás tu presupuesto mensual de ${selectedCategory.name}`
                    : `Te acercas al tope mensual de ${selectedCategory.name}`}
                </p>
                <p className="mt-0.5 opacity-90">
                  Con este gasto llevarás{" "}
                  <strong>
                    {formatMoney(
                      projectedBudgetWarning.projected,
                      projectedBudgetWarning.currency,
                    )}
                  </strong>{" "}
                  de{" "}
                  {formatMoney(
                    projectedBudgetWarning.limit,
                    projectedBudgetWarning.currency,
                  )}{" "}
                  ({Math.round(projectedBudgetWarning.pct)}%).
                </p>
              </div>
            </div>
          )}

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
                      ? "Descripción del ingreso"
                      : "Descripción del gasto"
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
              placeholder="Nota o referencia adicional (opcional)"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-500"
            />
          </div>

          {/* Receipt / QR Image or PDF Invoice Attachments (up to 3 files) */}
          <div className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <Receipt className="h-3.5 w-3.5 text-emerald-400" />
              Comprobante QR y/o Factura PDF (opcional, hasta 3 archivos)
            </label>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={handleReceiptFileChange}
              className="hidden"
            />

            {receiptPaths.length > 0 && (
              <div className="space-y-2">
                {receiptPaths.map((p, idx) => {
                  const pdf = isPdfReceiptPath(p);
                  const preview = receiptPreviews[p];
                  return (
                    <div
                      key={p}
                      className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        {pdf ? (
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-rose-500/40 bg-rose-500/15 text-rose-400">
                            <FileText className="h-5 w-5" />
                          </div>
                        ) : preview ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={preview}
                            alt="Vista previa comprobante"
                            className="h-11 w-11 shrink-0 rounded-lg border border-slate-700 object-cover"
                          />
                        ) : (
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-900">
                            <Receipt className="h-5 w-5 text-emerald-400" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-white">
                            {pdf
                              ? `Factura PDF #${idx + 1}`
                              : `Imagen / QR #${idx + 1}`}
                          </p>
                          <p className="text-[11px] text-emerald-400">
                            Guardado en bóveda privada
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={uploadingReceipt}
                        onClick={() => handleRemoveReceipt(p)}
                        className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                        title="Quitar archivo"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {receiptPaths.length < 3 && (
              <button
                type="button"
                disabled={uploadingReceipt}
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-700 bg-slate-950/60 px-4 py-2.5 text-xs font-medium text-slate-300 transition hover:border-emerald-500/60 hover:text-white disabled:opacity-60"
              >
                {uploadingReceipt ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
                    Subiendo archivo privado...
                  </>
                ) : receiptPaths.length > 0 ? (
                  <>
                    <Plus className="h-4 w-4 text-emerald-400" />
                    Adjuntar otro archivo (Imagen QR o Factura PDF)
                  </>
                ) : (
                  <>
                    <Camera className="h-4 w-4 text-emerald-400" />
                    Adjuntar Imagen (QR), Factura PDF o ambos (máx. 10 MB)
                  </>
                )}
              </button>
            )}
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
                submitting ||
                uploadingReceipt ||
                insufficientBalance ||
                activeAccounts.length === 0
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
