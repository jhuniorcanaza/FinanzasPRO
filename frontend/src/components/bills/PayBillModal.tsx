"use client";

import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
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
  const [alreadyRecorded, setAlreadyRecorded] = useState(false);
  const [accountId, setAccountId] = useState("");
  const [notes, setNotes] = useState("");
  const [receiptPaths, setReceiptPaths] = useState<string[]>([]);
  const [receiptPreviews, setReceiptPreviews] = useState<
    Record<string, string>
  >({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!bill) return;
    const defaultMonths = Math.max(1, Math.min(6, bill.unpaidMonthsCount || 1));
    setMonthsCovered(defaultMonths);
    setAmount(String(Number((bill.amount * defaultMonths).toFixed(2))));
    setAlreadyRecorded(false);
    const preferredAcc =
      bill.accountId && matchingAccounts.some((a) => a.id === bill.accountId)
        ? bill.accountId
        : (matchingAccounts[0]?.id ?? "");
    setAccountId(preferredAcc);
    setNotes("");
    setReceiptPaths([]);
    setReceiptPreviews({});
    setCopiedKey(null);
    setRevealedKeys({});
    setError(null);
  }, [bill, matchingAccounts]);

  if (!bill) return null;

  const selectedAccount = matchingAccounts.find((a) => a.id === accountId);
  const numericAmount = Number(amount);
  const insufficient =
    !alreadyRecorded &&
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

  async function handleCopyValue(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 1800);
    } catch {}
  }

  async function handleReceiptChange(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;

    const remainingSlots = 3 - receiptPaths.length;
    if (remainingSlots <= 0) {
      setError("Puedes adjuntar como máximo 3 archivos (ej. QR + Factura PDF).");
      return;
    }

    setUploading(true);
    setError(null);
    try {
      const uploadedList: string[] = [];
      for (const file of files.slice(0, remainingSlots)) {
        const uploaded = await uploadReceiptPhoto(file);
        uploadedList.push(uploaded);
        if (!isPdfReceiptPath(uploaded)) {
          const signed = await getReceiptSignedUrl(uploaded);
          if (signed) {
            setReceiptPreviews((prev) => ({ ...prev, [uploaded]: signed }));
          }
        }
      }
      setReceiptPaths((prev) => [...prev, ...uploadedList].slice(0, 3));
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

  function handleRemoveAttachment(pathToRemove: string) {
    void deleteReceiptPhoto(pathToRemove);
    setReceiptPaths((prev) => prev.filter((p) => p !== pathToRemove));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!bill) return;
    setError(null);

    if (!alreadyRecorded && !accountId) {
      setError("Selecciona la cuenta desde donde pagaste.");
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError("Ingresa el monto real pagado.");
      return;
    }
    if (!alreadyRecorded && insufficient && selectedAccount) {
      setError(
        `Saldo insuficiente en ${selectedAccount.name} (disponible ${formatMoney(selectedAccount.currentBalance, selectedAccount.currency)}).`,
      );
      return;
    }

    const serializedReceipts = alreadyRecorded
      ? null
      : joinReceiptPaths(receiptPaths);

    setSubmitting(true);
    try {
      await apiFetch(`/goals/recurring/${bill.id}/pay`, {
        method: "POST",
        body: JSON.stringify({
          amount: Number(numericAmount.toFixed(2)),
          monthsCovered,
          alreadyRecorded,
          ...(!alreadyRecorded ? { accountId } : {}),
          ...(notes.trim() ? { notes: notes.trim() } : {}),
          ...(serializedReceipts ? { receiptUrl: serializedReceipts } : {}),
        }),
      });
      onPaid(
        alreadyRecorded
          ? `Servicio "${bill.name}" marcado como pagado (${monthsCovered} ${monthsCovered === 1 ? "mes" : "meses"}) sin descontar doble de tus cuentas.`
          : `Pago de ${bill.name} (${formatMoney(numericAmount, bill.currency)}${monthsCovered > 1 ? ` · ${monthsCovered} meses` : ""}) registrado y descontado de ${selectedAccount?.name}.`,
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

  const serviceDetails = bill.serviceDetails ?? [];

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-2 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-800 bg-[#121826] p-5 shadow-2xl sm:p-6">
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
            className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Quick Portal & Copyable Service Credentials inside Pay Modal */}
        {(bill.paymentUrl || serviceDetails.length > 0) && (
          <div className="mb-4 space-y-2 rounded-xl border border-sky-500/30 bg-sky-500/10 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-bold text-sky-300">
                Datos rápidos para pagar
              </p>
              {bill.paymentUrl && (
                <a
                  href={bill.paymentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-sky-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 transition hover:opacity-90"
                >
                  Pagar en línea
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
            {serviceDetails.length > 0 && (
              <div className="space-y-1.5">
                {serviceDetails.map((d, idx) => {
                  const key = `${idx}-${d.label}`;
                  const isSecret = Boolean(d.secret);
                  const revealed = Boolean(revealedKeys[key]);
                  return (
                    <div
                      key={key}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-950/70 px-2.5 py-1.5 text-xs"
                    >
                      <div className="min-w-0 truncate">
                        <span className="text-slate-400">{d.label}: </span>
                        <span className="font-mono font-bold text-white">
                          {isSecret && !revealed ? "••••••" : d.value}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {isSecret && (
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedKeys((prev) => ({
                                ...prev,
                                [key]: !prev[key],
                              }))
                            }
                            className="rounded p-1 text-slate-400 hover:text-white"
                            title={revealed ? "Ocultar" : "Mostrar"}
                          >
                            {revealed ? (
                              <EyeOff className="h-3.5 w-3.5" />
                            ) : (
                              <Eye className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleCopyValue(key, d.value)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-slate-200 hover:border-emerald-500/60 hover:text-white"
                        >
                          {copiedKey === key ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-400" />
                              Copiado
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              Copiar
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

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
                pagarlos juntos, tu próximo vencimiento avanzará
                automáticamente.
              </p>
            )}
          </div>

          {/* Reconciliation toggle (#14): avoid double-deduction if already registered in Movimientos */}
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-800 bg-slate-950/70 p-3 transition hover:border-sky-500/40">
            <input
              type="checkbox"
              checked={alreadyRecorded}
              onChange={(e) => setAlreadyRecorded(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-500"
            />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white">
                Ya registré este gasto antes en Movimientos
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Solo marcará el servicio como pagado y avanzará la próxima fecha
                sin descontar dinero otra vez de tu cuenta.
              </p>
            </div>
          </label>

          <div
            className={`grid gap-3 ${alreadyRecorded ? "grid-cols-1" : "sm:grid-cols-2"}`}
          >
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

            {!alreadyRecorded && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Cuenta / Banco
                </label>
                <select
                  value={accountId}
                  required
                  onChange={(e) => setAccountId(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2.5 pr-8 pl-3 text-sm text-white outline-none focus:border-emerald-500"
                >
                  {matchingAccounts.length === 0 ? (
                    <option value="">
                      Sin cuentas en {bill.currency === "USD" ? "USD" : "Bs"}
                    </option>
                  ) : (
                    matchingAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} (
                        {formatMoney(acc.currentBalance, acc.currency)})
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}
          </div>

          {alreadyRecorded && (
            <p className="rounded-xl border border-sky-500/35 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
              Conciliación segura: tus cuentas bancarias y tu historial de
              Movimientos no se modificarán.
            </p>
          )}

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
              placeholder="Referencia o detalle del pago (opcional)"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
            />
          </div>

          {/* Optional Image QR and/or PDF Invoice (up to 3 attachments) */}
          {!alreadyRecorded && (
          <div className="space-y-2">
            <input
              ref={fileRef}
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={handleReceiptChange}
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
                      className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-2"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        {pdf ? (
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-rose-500/40 bg-rose-500/15 text-rose-400">
                            <FileText className="h-5 w-5" />
                          </div>
                        ) : preview ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={preview}
                            alt="Comprobante"
                            className="h-10 w-10 shrink-0 rounded-lg object-cover"
                          />
                        ) : (
                          <Receipt className="h-5 w-5 text-emerald-400" />
                        )}
                        <span className="truncate text-xs font-medium text-emerald-300">
                          {pdf
                            ? `Factura PDF #${idx + 1} adjunta`
                            : `Captura QR / Imagen #${idx + 1} adjunta`}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveAttachment(p)}
                        className="rounded-lg p-1.5 text-slate-400 hover:text-rose-400"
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
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-700 bg-slate-950/60 px-3 py-2.5 text-xs font-medium text-slate-300 hover:border-emerald-500/60 hover:text-white"
              >
                {uploading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
                    Subiendo archivo...
                  </>
                ) : receiptPaths.length > 0 ? (
                  <>
                    <Plus className="h-4 w-4 text-emerald-400" />
                    Adjuntar otro (Factura PDF o Imagen QR)
                  </>
                ) : (
                  <>
                    <Camera className="h-4 w-4 text-emerald-400" />
                    Adjuntar Factura PDF, Imagen QR o ambos (opcional)
                  </>
                )}
              </button>
            )}
          </div>
          )}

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
              disabled={submitting || uploading || insufficient}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-5 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {submitting
                ? "Guardando..."
                : alreadyRecorded
                  ? "Marcar como pagado"
                  : "Confirmar pago"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
