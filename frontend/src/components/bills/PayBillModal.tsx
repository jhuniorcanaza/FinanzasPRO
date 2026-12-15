"use client";

import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Camera, CheckCircle2, Loader2, Receipt, Trash2, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import {
  deleteReceiptPhoto,
  getReceiptSignedUrl,
  uploadReceiptPhoto,
} from "@/lib/storage";
import type { AccountItem, RecurringExpenseItem } from "@/types/finance";

interface PayBillModalProps {
  bill: RecurringExpenseItem | null;
  accounts: AccountItem[];
  onClose: () => void;
  onPaid: (message: string) => void;
}

export function PayBillModal({
  bill,
  accounts,
  onClose,
  onPaid,
}: PayBillModalProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const matchingAccounts = useMemo(
    () =>
      accounts.filter(
        (a) => !a.isArchived && (!bill || a.currency === bill.currency),
      ),
    [accounts, bill],
  );

  const [monthsCovered, setMonthsCovered] = useState(1);
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState("");
  const [notes, setNotes] = useState("");
  const [receiptPath, setReceiptPath] = useState<string | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!bill) return;
    const defaultMonths = Math.max(1, Math.min(6, bill.unpaidMonthsCount || 1));
    setMonthsCovered(defaultMonths);
    setAmount(String(Number((bill.amount * defaultMonths).toFixed(2))));
    setAccountId(matchingAccounts[0]?.id ?? "");
    setNotes("");
    setReceiptPath(null);
    setReceiptPreview(null);
    setError(null);
  }, [bill, matchingAccounts]);

  if (!bill) return null;

  const selectedAccount = matchingAccounts.find((a) => a.id === accountId);
  const numericAmount = Number(amount);
  const insufficient =
    Boolean(selectedAccount) &&
    selectedAccount!.type !== "CREDIT_CARD" &&
    Number.isFinite(numericAmount) &&
    numericAmount > selectedAccount!.currentBalance;

  function handleChangeMonths(nextMonths: number) {
    setMonthsCovered(nextMonths);
    if (bill) {
      setAmount(String(Number((bill.amount * nextMonths).toFixed(2))));
    }
  }

  async function handleReceiptChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const uploaded = await uploadReceiptPhoto(file);
      const signed = await getReceiptSignedUrl(uploaded);
      if (receiptPath) void deleteReceiptPhoto(receiptPath);
      setReceiptPath(uploaded);
      setReceiptPreview(signed);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo subir el comprobante.",
      );
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!bill) return;
    setError(null);

    if (!accountId) {
      setError("Selecciona la cuenta desde donde pagaste.");
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError("Ingresa el monto real pagado.");
      return;
    }
    if (insufficient && selectedAccount) {
      setError(
        `Saldo insuficiente en ${selectedAccount.name} (disponible ${formatMoney(selectedAccount.currentBalance, selectedAccount.currency)}).`,
      );
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch(`/goals/recurring/${bill.id}/pay`, {
        method: "POST",
        body: JSON.stringify({
          amount: Number(numericAmount.toFixed(2)),
          accountId,
          monthsCovered,
          ...(notes.trim() ? { notes: notes.trim() } : {}),
          ...(receiptPath ? { receiptUrl: receiptPath } : {}),
        }),
      });
      onPaid(
        `Pago de ${bill.name} (${formatMoney(numericAmount, bill.currency)}${monthsCovered > 1 ? ` · ${monthsCovered} meses` : ""}) registrado y descontado de ${selectedAccount?.name}.`,
      );
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo registrar el pago.",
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
              Registrar pago: {bill.name}
            </h2>
            <p className="text-xs text-slate-400">
              {bill.billingType === "VARIABLE"
                ? `Servicio variable (estimado ${formatMoney(bill.amount, bill.currency)}/mes). Escribe el monto exacto de tu factura.`
                : `Tarifa fija (${formatMoney(bill.amount, bill.currency)}/mes). Puedes pagar 1 o varios meses acumulados juntos.`}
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
          {/* Months covered selector */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              ¿Cuántos meses estás pagando hoy?
            </label>
            <div className="grid grid-cols-4 gap-2">
              {[1, 2, 3, 6].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => handleChangeMonths(m)}
                  className={`rounded-lg border py-2 text-xs font-bold transition ${
                    monthsCovered === m
                      ? "border-emerald-500 bg-emerald-500 text-slate-950"
                      : "border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-600"
                  }`}
                >
                  {m} {m === 1 ? "mes" : "meses"}
                </button>
              ))}
            </div>
            {bill.unpaidMonthsCount > 1 && (
              <p className="mt-1.5 text-[11px] text-amber-300">
                Tienes {bill.unpaidMonthsCount} meses pendientes acumulados. Al
                pagarlos juntos, tu próximo vencimiento avanzará automáticamente.
              </p>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Monto real pagado ({bill.currency === "USD" ? "USD" : "Bs"})
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-base font-bold text-white outline-none focus:border-emerald-500"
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
                {matchingAccounts.length === 0 ? (
                  <option value="">Sin cuentas en {bill.currency}</option>
                ) : (
                  matchingAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({formatMoney(acc.currentBalance, acc.currency)})
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          {insufficient && selectedAccount && (
            <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              Saldo insuficiente en {selectedAccount.name}.
            </p>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Nota / Meses cubiertos (opcional)
            </label>
            <input
              type="text"
              maxLength={250}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Factura nov + dic pagada por QR"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
            />
          </div>

          {/* Optional QR Receipt */}
          <div>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleReceiptChange}
              className="hidden"
            />
            {receiptPath ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  {receiptPreview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={receiptPreview}
                      alt="Comprobante"
                      className="h-10 w-10 rounded-lg object-cover"
                    />
                  ) : (
                    <Receipt className="h-5 w-5 text-emerald-400" />
                  )}
                  <span className="truncate text-xs font-medium text-emerald-300">
                    Comprobante QR adjunto
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void deleteReceiptPhoto(receiptPath);
                    setReceiptPath(null);
                    setReceiptPreview(null);
                  }}
                  className="rounded-lg p-1.5 text-slate-400 hover:text-rose-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-700 bg-slate-950/60 px-3 py-2.5 text-xs font-medium text-slate-300 hover:border-emerald-500/60 hover:text-white"
              >
                {uploading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
                    Subiendo comprobante...
                  </>
                ) : (
                  <>
                    <Camera className="h-4 w-4 text-emerald-400" />
                    Adjuntar factura o captura QR (opcional)
                  </>
                )}
              </button>
            )}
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
              disabled={submitting || uploading || insufficient || !accountId}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {submitting ? "Registrando..." : "Confirmar pago"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
