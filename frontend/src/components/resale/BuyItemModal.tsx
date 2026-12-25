"use client";

import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ImagePlus,
  Info,
  Loader2,
  Plus,
  Split,
  Trash2,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatMoney, toLocalDateTimeInput } from "@/lib/format";
import { uploadResalePhoto } from "@/lib/storage";
import type { AccountItem, Currency, ResaleItem } from "@/types/finance";

interface BuyItemModalProps {
  open: boolean;
  itemToEdit?: ResaleItem | null;
  accounts: AccountItem[];
  onClose: () => void;
  onSaved: (message: string) => void;
}

interface ExtraDraft {
  id: string;
  description: string;
  amount: string;
  accountId: string;
}

interface PaymentSplitDraft {
  id: string;
  accountId: string;
  amount: string;
}

export function BuyItemModal({
  open,
  itemToEdit = null,
  accounts,
  onClose,
  onSaved,
}: BuyItemModalProps) {
  const isEditing = Boolean(itemToEdit);
  const activeAccounts = useMemo(
    () => accounts.filter((a) => !a.isArchived),
    [accounts],
  );

  const [name, setName] = useState("");
  const [source, setSource] = useState("");
  const [status, setStatus] = useState<"IN_STOCK" | "IN_REPAIR" | "RESERVED">(
    "IN_STOCK",
  );
  const [quantity, setQuantity] = useState("1");
  const [purchasePrice, setPurchasePrice] = useState("");
  const [deductFromAccount, setDeductFromAccount] = useState(true);
  const [purchaseAccountId, setPurchaseAccountId] = useState("");
  const [splitPayment, setSplitPayment] = useState(false);
  const [paymentSplits, setPaymentSplits] = useState<PaymentSplitDraft[]>([]);
  const [manualCurrency, setManualCurrency] = useState<Currency>("BOB");
  const [description, setDescription] = useState("");
  const [notes, setNotes] = useState("");
  const [purchaseDateValue, setPurchaseDateValue] = useState("");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [extraCosts, setExtraCosts] = useState<ExtraDraft[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (itemToEdit) {
      setName(itemToEdit.name);
      setSource(itemToEdit.source || "");
      setStatus(
        itemToEdit.status === "SOLD" ? "IN_STOCK" : itemToEdit.status,
      );
      setQuantity(String(itemToEdit.quantity || 1));
      setPurchasePrice(String(itemToEdit.purchasePrice));
      setPurchaseAccountId(activeAccounts[0]?.id ?? "");
      setSplitPayment(false);
      setPaymentSplits([]);
      setDescription(itemToEdit.description ?? "");
      setNotes(itemToEdit.notes ?? "");
      setPurchaseDateValue(toLocalDateTimeInput(itemToEdit.purchaseDate));
      setImageUrl(itemToEdit.imageUrl ?? null);
      setExtraCosts([]);
    } else {
      setName("");
      setSource("");
      setStatus("IN_STOCK");
      setQuantity("1");
      setPurchasePrice("");
      setDeductFromAccount(true);
      setPurchaseAccountId(activeAccounts[0]?.id ?? "");
      setSplitPayment(false);
      setPaymentSplits([]);
      setManualCurrency(activeAccounts[0]?.currency ?? "BOB");
      setDescription("");
      setNotes("");
      setPurchaseDateValue(toLocalDateTimeInput());
      setImageUrl(null);
      setExtraCosts([]);
    }
  }, [open, itemToEdit, activeAccounts]);

  const purchaseAccount = activeAccounts.find(
    (a) => a.id === purchaseAccountId,
  );
  const effectiveCurrency: Currency = deductFromAccount
    ? purchaseAccount?.currency ?? "BOB"
    : manualCurrency;
  const sameCurrencyAccounts = useMemo(
    () =>
      activeAccounts.filter((a) => a.currency === effectiveCurrency),
    [activeAccounts, effectiveCurrency],
  );

  const numericQuantity = Math.max(1, Math.floor(Number(quantity) || 1));
  const numericPrice = Number(purchasePrice);
  const validPrice =
    Number.isFinite(numericPrice) && numericPrice > 0 ? numericPrice : 0;
  const extraSum = deductFromAccount
    ? extraCosts.reduce((sum, item) => {
        const n = Number(item.amount);
        return sum + (Number.isFinite(n) && n > 0 ? n : 0);
      }, 0)
    : 0;
  const totalInvestedPreview = validPrice + extraSum;
  const unitPricePreview =
    validPrice > 0
      ? Number((validPrice / numericQuantity).toFixed(2))
      : 0;
  const unitTotalPreview =
    totalInvestedPreview > 0
      ? Number((totalInvestedPreview / numericQuantity).toFixed(2))
      : 0;

  const splitSum = useMemo(
    () =>
      Number(
        paymentSplits
          .reduce((sum, row) => {
            const n = Number(row.amount);
            return sum + (Number.isFinite(n) && n > 0 ? n : 0);
          }, 0)
          .toFixed(2),
      ),
    [paymentSplits],
  );
  const splitRemaining = Number((validPrice - splitSum).toFixed(2));
  const splitMatches =
    validPrice > 0 && Math.abs(splitRemaining) <= 0.01;

  if (!open) return null;

  function enableSplitPayment() {
    if (sameCurrencyAccounts.length < 2) return;
    const firstAcc = purchaseAccount ?? sameCurrencyAccounts[0];
    const secondAcc =
      sameCurrencyAccounts.find((a) => a.id !== firstAcc.id) ??
      sameCurrencyAccounts[1];
    setSplitPayment(true);
    setPaymentSplits([
      {
        id: `sp-1-${Date.now()}`,
        accountId: firstAcc.id,
        amount: "",
      },
      {
        id: `sp-2-${Date.now()}`,
        accountId: secondAcc.id,
        amount: "",
      },
    ]);
  }

  function disableSplitPayment() {
    if (paymentSplits[0]?.accountId) {
      setPurchaseAccountId(paymentSplits[0].accountId);
    }
    setSplitPayment(false);
    setPaymentSplits([]);
  }

  function updateSplitRow(
    id: string,
    field: "accountId" | "amount",
    value: string,
  ) {
    setPaymentSplits((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [field]: value } : row)),
    );
  }

  function fillRemainderIntoRow(id: string) {
    if (validPrice <= 0) return;
    const othersSum = paymentSplits.reduce((sum, row) => {
      if (row.id === id) return sum;
      const n = Number(row.amount);
      return sum + (Number.isFinite(n) && n > 0 ? n : 0);
    }, 0);
    const rem = Number(Math.max(0, validPrice - othersSum).toFixed(2));
    if (rem > 0) {
      updateSplitRow(id, "amount", String(rem));
    }
  }

  function addSplitRow() {
    const usedIds = new Set(paymentSplits.map((r) => r.accountId));
    const nextAcc =
      sameCurrencyAccounts.find((a) => !usedIds.has(a.id)) ??
      sameCurrencyAccounts[0];
    if (!nextAcc) return;
    setPaymentSplits((prev) => [
      ...prev,
      {
        id: `sp-${Date.now()}-${Math.random()}`,
        accountId: nextAcc.id,
        amount: "",
      },
    ]);
  }

  function removeSplitRow(id: string) {
    setPaymentSplits((prev) => {
      const next = prev.filter((r) => r.id !== id);
      if (next.length < 2) {
        setSplitPayment(false);
        return [];
      }
      return next;
    });
  }

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploadingPhoto(true);
    try {
      const url = await uploadResalePhoto(file);
      setImageUrl(url);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo subir la foto.",
      );
    } finally {
      setUploadingPhoto(false);
    }
  }

  function addExtraRow(defaultDesc = "Pasajes recogida") {
    const cashAcc =
      sameCurrencyAccounts.find((a) => a.type === "CASH") ??
      sameCurrencyAccounts[0];
    setExtraCosts((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random()}`,
        description: defaultDesc,
        amount: "",
        accountId: cashAcc?.id ?? purchaseAccountId,
      },
    ]);
  }

  function updateExtraRow(
    id: string,
    field: keyof Omit<ExtraDraft, "id">,
    value: string,
  ) {
    setExtraCosts((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [field]: value } : row)),
    );
  }

  function removeExtraRow(id: string) {
    setExtraCosts((prev) => prev.filter((row) => row.id !== id));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (name.trim().length < 2) {
      setError("Ingresa el nombre del equipo o producto (mínimo 2 caracteres).");
      return;
    }

    setSubmitting(true);
    try {
      if (isEditing && itemToEdit) {
        await apiFetch(`/resale/${itemToEdit.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            name: name.trim(),
            source: source.trim() || "Compra directa",
            ...(itemToEdit.status !== "SOLD" ? { status } : {}),
            description: description.trim() || null,
            notes: notes.trim() || null,
            imageUrl: imageUrl || null,
            ...(purchaseDateValue
              ? { purchaseDate: new Date(purchaseDateValue).toISOString() }
              : {}),
          }),
        });
        onSaved(`Producto "${name.trim()}" actualizado.`);
      } else {
        if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
          setError("Ingresa un precio de compra mayor a 0.");
          return;
        }
        if (!Number.isInteger(numericQuantity) || numericQuantity < 1) {
          setError("La cantidad debe ser un número entero mayor o igual a 1.");
          return;
        }

        let cleanedSplits: Array<{ accountId: string; amount: number }> = [];
        if (deductFromAccount) {
          if (splitPayment) {
            cleanedSplits = paymentSplits
              .filter((r) => r.accountId && Number(r.amount) > 0)
              .map((r) => ({
                accountId: r.accountId,
                amount: Number(Number(r.amount).toFixed(2)),
              }));
            if (cleanedSplits.length === 0) {
              setError("Ingresa el monto pagado en cada cuenta.");
              return;
            }
            const totalSplit = Number(
              cleanedSplits.reduce((s, r) => s + r.amount, 0).toFixed(2),
            );
            if (Math.abs(totalSplit - numericPrice) > 0.01) {
              setError(
                `La suma del pago dividido (${formatMoney(totalSplit, effectiveCurrency)}) debe coincidir con el precio de compra (${formatMoney(numericPrice, effectiveCurrency)}).`,
              );
              return;
            }
          } else if (!purchaseAccountId) {
            setError("Selecciona la cuenta desde donde pagaste.");
            return;
          }
        }

        const cleanedExtras = deductFromAccount
          ? extraCosts
              .filter((row) => Number(row.amount) > 0)
              .map((row) => ({
                description: row.description.trim() || "Costo extra",
                amount: Number(Number(row.amount).toFixed(2)),
                accountId: row.accountId,
              }))
          : [];

        await apiFetch("/resale", {
          method: "POST",
          body: JSON.stringify({
            name: name.trim(),
            source: source.trim() || "Compra directa",
            status,
            quantity: numericQuantity,
            purchasePrice: Number(numericPrice.toFixed(2)),
            deductFromAccount,
            ...(deductFromAccount
              ? splitPayment
                ? { paymentSplits: cleanedSplits }
                : { purchaseAccountId }
              : { currency: manualCurrency }),
            ...(description.trim() ? { description: description.trim() } : {}),
            ...(notes.trim() ? { notes: notes.trim() } : {}),
            ...(purchaseDateValue
              ? { purchaseDate: new Date(purchaseDateValue).toISOString() }
              : {}),
            ...(imageUrl ? { imageUrl } : {}),
            ...(cleanedExtras.length > 0
              ? { initialExtraCosts: cleanedExtras }
              : {}),
          }),
        });
        onSaved(
          !deductFromAccount
            ? `Stock previo "${name.trim()}" registrado (${numericQuantity}x · ${formatMoney(unitPricePreview, effectiveCurrency)} c/u) sin descontar tus cuentas.`
            : splitPayment && cleanedSplits.length > 1
              ? `Compra de "${name.trim()}" registrada y dividida entre ${cleanedSplits.length} cuentas.`
              : numericQuantity > 1
                ? `Lote de ${numericQuantity}x "${name.trim()}" registrado (${formatMoney(unitTotalPreview, effectiveCurrency)} c/u).`
                : `Compra de "${name.trim()}" registrada y descontada de tus cuentas.`,
        );
      }
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo guardar el producto.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-800 bg-[#121826] p-6 shadow-2xl">
        <div className="mb-5 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-white">
              {isEditing ? "Editar producto" : "Registrar compra"}
            </h2>
            <p className="text-xs text-slate-400">
              {isEditing
                ? "Actualiza la foto, nombre, estado o notas del producto."
                : "Descuenta la compra (en 1 cuenta o dividida entre efectivo y QR) sin afectar tus gastos personales."}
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
          {/* Photo upload */}
          <div className="flex items-center gap-4 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
            {imageUrl ? (
              <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-slate-700">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imageUrl}
                  alt="Foto del producto"
                  className="h-full w-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => setImageUrl(null)}
                  className="absolute top-1 right-1 rounded-full bg-black/75 p-1 text-white hover:bg-rose-500"
                  title="Quitar foto"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-700 bg-slate-900 text-slate-500">
                {uploadingPhoto ? (
                  <Loader2 className="h-5 w-5 animate-spin text-emerald-400" />
                ) : (
                  <ImagePlus className="h-6 w-6" />
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-white">
                Foto del producto (opcional)
              </p>
              <p className="text-[11px] text-slate-400">
                Se guarda de forma segura en la nube (JPG, PNG o WebP, máx. 5 MB).
              </p>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/60 hover:text-white">
                <ImagePlus className="h-3.5 w-3.5 text-emerald-400" />
                {uploadingPhoto
                  ? "Subiendo foto..."
                  : imageUrl
                    ? "Cambiar foto"
                    : "Subir foto"}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={uploadingPhoto}
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Nombre del producto
              </label>
              <input
                type="text"
                required
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. UPS Forza 2200W, Audífonos, Celular"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Proveedor / Origen (opcional)
              </label>
              <input
                type="text"
                maxLength={80}
                value={source}
                onChange={(e) => setSource(e.target.value)}
                placeholder="Ej. Facebook Marketplace, TikTok, Mayorista"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {!isEditing && (
            <>
              {/* Existing Stock Toggle */}
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 transition hover:border-emerald-500/40">
                <input
                  type="checkbox"
                  checked={!deductFromAccount}
                  onChange={(e) => {
                    const alreadyOwned = e.target.checked;
                    setDeductFromAccount(!alreadyOwned);
                    if (alreadyOwned) {
                      setExtraCosts([]);
                      setSplitPayment(false);
                      setPaymentSplits([]);
                    }
                  }}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-600 accent-emerald-500"
                />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white">
                    Ya tenía este stock comprado anteriormente (no descontar de
                    mis cuentas hoy)
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Úsalo si ya pagaste este producto antes de usar Finly. Así
                    tu banco no se descuadra y cuando lo vendas igual
                    calcularemos tu ganancia exacta.
                  </p>
                </div>
              </label>

              <div className="grid gap-3 sm:grid-cols-12">
                <div className="sm:col-span-3">
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Cantidad
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="1"
                    max="10000"
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    placeholder="1"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-bold text-white outline-none focus:border-emerald-500"
                  />
                </div>

                <div className={splitPayment ? "sm:col-span-9" : "sm:col-span-4"}>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    {numericQuantity > 1
                      ? `Costo total (${effectiveCurrency === "USD" ? "USD" : "Bs"})`
                      : `Precio de compra (${effectiveCurrency === "USD" ? "USD" : "Bs"})`}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={purchasePrice}
                    onChange={(e) => setPurchasePrice(e.target.value)}
                    placeholder={numericQuantity > 1 ? "Ej. 1350.00" : "Ej. 850.00"}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm font-bold text-white outline-none focus:border-emerald-500"
                  />
                </div>

                {deductFromAccount && !splitPayment ? (
                  <div className="sm:col-span-5">
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Pagado desde (Cuenta / Banco)
                    </label>
                    <select
                      value={purchaseAccountId}
                      required
                      onChange={(e) => {
                        setPurchaseAccountId(e.target.value);
                        setExtraCosts([]);
                      }}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                    >
                      {activeAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name} ({formatMoney(acc.currentBalance, acc.currency)})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : !deductFromAccount ? (
                  <div className="sm:col-span-5">
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Moneda del costo
                    </label>
                    <select
                      value={manualCurrency}
                      onChange={(e) =>
                        setManualCurrency(e.target.value as Currency)
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                    >
                      <option value="BOB">Bolivianos (Bs)</option>
                      <option value="USD">Dólares (USD)</option>
                    </select>
                  </div>
                ) : null}
              </div>

              {/* Split Payment Toggle & Builder (Efectivo + Banco/QR) */}
              {deductFromAccount && sameCurrencyAccounts.length >= 2 && (
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Split className="h-4 w-4 text-sky-400" />
                      <div>
                        <p className="text-xs font-semibold text-white">
                          ¿Pagaste combinando cuentas? (ej. Efectivo + BCP / QR)
                        </p>
                        <p className="text-[11px] text-slate-400">
                          Divide la compra en 2 o más cuentas en{" "}
                          {effectiveCurrency === "USD" ? "USD" : "Bs"}.
                        </p>
                      </div>
                    </div>

                    {splitPayment ? (
                      <button
                        type="button"
                        onClick={disableSplitPayment}
                        className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-slate-800"
                      >
                        Usar 1 sola cuenta
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={enableSplitPayment}
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-xs font-semibold text-sky-300 hover:bg-sky-500/20"
                      >
                        <Split className="h-3.5 w-3.5" />
                        Dividir pago
                      </button>
                    )}
                  </div>

                  {splitPayment && (
                    <div className="mt-3 space-y-2.5 border-t border-slate-800 pt-3">
                      {paymentSplits.map((row, idx) => (
                        <div
                          key={row.id}
                          className="grid items-center gap-2 sm:grid-cols-12"
                        >
                          <select
                            value={row.accountId}
                            onChange={(e) =>
                              updateSplitRow(row.id, "accountId", e.target.value)
                            }
                            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white outline-none focus:border-emerald-500 sm:col-span-6"
                          >
                            {sameCurrencyAccounts.map((acc) => (
                              <option key={acc.id} value={acc.id}>
                                {acc.name} (
                                {formatMoney(acc.currentBalance, acc.currency)})
                              </option>
                            ))}
                          </select>

                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            required
                            value={row.amount}
                            onChange={(e) =>
                              updateSplitRow(row.id, "amount", e.target.value)
                            }
                            placeholder={idx === 0 ? "Ej. 500.00" : "Ej. 350.00"}
                            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-bold text-white outline-none focus:border-emerald-500 sm:col-span-3"
                          />

                          <div className="flex items-center justify-end gap-1 sm:col-span-3">
                            {validPrice > 0 && !splitMatches && (
                              <button
                                type="button"
                                onClick={() => fillRemainderIntoRow(row.id)}
                                className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[10px] font-semibold text-emerald-300 hover:bg-emerald-500/20"
                                title="Llenar monto restante"
                              >
                                Resto
                              </button>
                            )}
                            {paymentSplits.length > 2 && (
                              <button
                                type="button"
                                onClick={() => removeSplitRow(row.id)}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                        {paymentSplits.length < sameCurrencyAccounts.length ? (
                          <button
                            type="button"
                            onClick={addSplitRow}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-300 hover:underline"
                          >
                            <Plus className="h-3 w-3" />
                            Agregar otra cuenta
                          </button>
                        ) : (
                          <span />
                        )}

                        {validPrice > 0 && (
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              splitMatches
                                ? "text-emerald-400"
                                : splitRemaining > 0
                                  ? "text-amber-300"
                                  : "text-rose-400"
                            }`}
                          >
                            {splitMatches ? (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Cuadra exacto (
                                {formatMoney(splitSum, effectiveCurrency)})
                              </>
                            ) : splitRemaining > 0 ? (
                              `Faltan asignar ${formatMoney(splitRemaining, effectiveCurrency)}`
                            ) : (
                              `Te pasaste por ${formatMoney(Math.abs(splitRemaining), effectiveCurrency)}`
                            )}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {!deductFromAccount && (
                <div className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  <span>
                    Se registrará solo como stock existente: no se descontará
                    dinero de tus bancos ni aparecerá como gasto o ingreso en tu
                    Resumen.
                  </span>
                </div>
              )}

              {numericQuantity > 1 && unitPricePreview > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3.5 py-2 text-xs">
                  <span className="text-sky-200">
                    Lote de <strong>{numericQuantity} unidades</strong> · podrás
                    venderlas de a 1 o por partes a distintos precios.
                  </span>
                  <span className="font-bold text-sky-300">
                    {formatMoney(unitPricePreview, effectiveCurrency)} c/u
                  </span>
                </div>
              )}

              {/* Initial extra costs (only when deducting a new purchase from accounts) */}
              {deductFromAccount && (
                <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-white">
                        Costos extra iniciales (ej. pasajes, envío, empaque)
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Puedes pagar el producto desde un banco y el envío o
                        pasajes en Efectivo.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => addExtraRow("Pasajes recogida")}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Agregar costo
                    </button>
                  </div>

                  {extraCosts.map((row) => (
                    <div
                      key={row.id}
                      className="grid items-center gap-2 sm:grid-cols-12"
                    >
                      <input
                        type="text"
                        value={row.description}
                        onChange={(e) =>
                          updateExtraRow(row.id, "description", e.target.value)
                        }
                        placeholder="Ej. Pasajes / Cargador"
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500 sm:col-span-5"
                      />
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={row.amount}
                        onChange={(e) =>
                          updateExtraRow(row.id, "amount", e.target.value)
                        }
                        placeholder="10.00"
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500 sm:col-span-2"
                      />
                      <select
                        value={row.accountId}
                        onChange={(e) =>
                          updateExtraRow(row.id, "accountId", e.target.value)
                        }
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white outline-none focus:border-emerald-500 sm:col-span-4"
                      >
                        {sameCurrencyAccounts.map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {acc.name} (
                            {formatMoney(acc.currentBalance, acc.currency)})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => removeExtraRow(row.id)}
                        className="flex justify-center rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400 sm:col-span-1"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}

                  {totalInvestedPreview > 0 && (
                    <div className="space-y-1 border-t border-slate-800 pt-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">
                          Costo real total invertido:
                        </span>
                        <span className="font-bold text-amber-300">
                          {formatMoney(totalInvestedPreview, effectiveCurrency)}
                        </span>
                      </div>
                      {numericQuantity > 1 && (
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">
                            Costo unitario real ({numericQuantity} unid.):
                          </span>
                          <span className="font-bold text-emerald-300">
                            {formatMoney(unitTotalPreview, effectiveCurrency)} c/u
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Fecha y hora de compra
              </label>
              <input
                type="datetime-local"
                value={purchaseDateValue}
                onChange={(e) => setPurchaseDateValue(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
              />
            </div>

            {!isEditing || itemToEdit?.status !== "SOLD" ? (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Estado en stock
                </label>
                <select
                  value={status}
                  onChange={(e) =>
                    setStatus(
                      e.target.value as "IN_STOCK" | "IN_REPAIR" | "RESERVED",
                    )
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                >
                  <option value="IN_STOCK">En stock (Listo para vender)</option>
                  <option value="IN_REPAIR">En reparación / limpieza</option>
                  <option value="RESERVED">Reservado por comprador</option>
                </select>
              </div>
            ) : (
              <div />
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Detalles / Notas (opcional)
            </label>
            <input
              type="text"
              maxLength={400}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Sin caja, batería al 92%, se puede vender en 320 Bs"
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
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || uploadingPhoto}
              className="rounded-lg bg-emerald-500 px-5 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              {submitting
                ? "Guardando..."
                : isEditing
                  ? "Guardar cambios"
                  : deductFromAccount
                    ? "Registrar compra"
                    : "Guardar en stock"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
