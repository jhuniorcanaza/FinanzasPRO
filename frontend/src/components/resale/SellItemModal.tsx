"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Plus,
  Sparkles,
  Split,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatMoney, toLocalDateTimeInput } from "@/lib/format";
import type { AccountItem, ResaleItem } from "@/types/finance";

interface SellItemModalProps {
  item: ResaleItem | null;
  accounts: AccountItem[];
  onClose: () => void;
  onSold: (message: string) => void;
}

interface SaleSplitDraft {
  id: string;
  accountId: string;
  amount: string;
}

export function SellItemModal({
  item,
  accounts,
  onClose,
  onSold,
}: SellItemModalProps) {
  const matchingAccounts = useMemo(
    () =>
      accounts.filter(
        (a) => !a.isArchived && (!item || a.currency === item.currency),
      ),
    [accounts, item],
  );

  const businessAccount = useMemo(
    () => matchingAccounts.find((a) => a.isBusinessCapital) ?? null,
    [matchingAccounts],
  );
  const personalAccount = useMemo(
    () => matchingAccounts.find((a) => !a.isBusinessCapital) ?? null,
    [matchingAccounts],
  );

  const [sellQuantity, setSellQuantity] = useState("1");
  const [salePrice, setSalePrice] = useState("");
  const [saleAccountId, setSaleAccountId] = useState("");
  const [splitSale, setSplitSale] = useState(false);
  const [saleSplits, setSaleSplits] = useState<SaleSplitDraft[]>([]);
  const [buyerName, setBuyerName] = useState("");
  const [notes, setNotes] = useState("");
  const [saleDateValue, setSaleDateValue] = useState("");
  const [includeDelivery, setIncludeDelivery] = useState(false);
  const [deliveryAmount, setDeliveryAmount] = useState("");
  const [deliveryAccountId, setDeliveryAccountId] = useState("");
  const [deliveryDesc, setDeliveryDesc] = useState("Pasajes entrega");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    setError(null);
    setSellQuantity("1");
    setSalePrice("");
    setSplitSale(false);
    setSaleSplits([]);
    setBuyerName("");
    setNotes("");
    setSaleDateValue(toLocalDateTimeInput());
    setIncludeDelivery(false);
    setDeliveryAmount("");
    setDeliveryDesc("Pasajes entrega");
    setSaleAccountId(businessAccount?.id ?? matchingAccounts[0]?.id ?? "");
    const cashAcc =
      matchingAccounts.find((a) => a.type === "CASH") ?? matchingAccounts[0];
    setDeliveryAccountId(cashAcc?.id ?? "");
  }, [item, matchingAccounts, businessAccount]);

  const isMultiUnit = Boolean(item && item.quantity > 1);
  const maxQty = Math.max(1, item?.remainingQuantity || 1);
  const qtyToSell = Math.min(
    maxQty,
    Math.max(1, Math.floor(Number(sellQuantity) || 1)),
  );

  const numSale = Number(salePrice);
  const numDelivery = includeDelivery ? Number(deliveryAmount) : 0;
  const safeDelivery =
    Number.isFinite(numDelivery) && numDelivery > 0 ? numDelivery : 0;

  // Exact allocated cost basis matching backend zero-drift math
  const allocatedCostForThisSale = item
    ? qtyToSell >= maxQty
      ? item.remainingCapitalInStock
      : Number(((item.lotBaseCost * qtyToSell) / item.quantity).toFixed(2))
    : 0;

  const finalCostForThisSale = Number(
    (allocatedCostForThisSale + safeDelivery).toFixed(2),
  );
  const hasValidSale = Number.isFinite(numSale) && numSale > 0;
  const unitSalePreview = hasValidSale
    ? Number((numSale / qtyToSell).toFixed(2))
    : 0;
  const projectedProfit = hasValidSale
    ? Number((numSale - finalCostForThisSale).toFixed(2))
    : 0;
  const projectedRoi =
    hasValidSale && finalCostForThisSale > 0
      ? Number(((projectedProfit / finalCostForThisSale) * 100).toFixed(1))
      : 0;

  const splitSum = useMemo(
    () =>
      Number(
        saleSplits
          .reduce((sum, r) => {
            const n = Number(r.amount);
            return sum + (Number.isFinite(n) && n > 0 ? n : 0);
          }, 0)
          .toFixed(2),
      ),
    [saleSplits],
  );
  const splitRemaining = hasValidSale
    ? Number((numSale - splitSum).toFixed(2))
    : 0;
  const splitMatches = hasValidSale && Math.abs(splitRemaining) <= 0.01;

  if (!item) return null;

  const canSmartProfitSplit =
    hasValidSale &&
    projectedProfit > 0 &&
    Boolean(businessAccount) &&
    Boolean(personalAccount);

  const halfProfitPersonal = canSmartProfitSplit
    ? Number((projectedProfit * 0.5).toFixed(2))
    : 0;
  const halfProfitBusiness = canSmartProfitSplit
    ? Number((numSale - halfProfitPersonal).toFixed(2))
    : 0;

  const fullProfitPersonal = canSmartProfitSplit
    ? Number(projectedProfit.toFixed(2))
    : 0;
  const fullProfitBusiness = canSmartProfitSplit
    ? Number((numSale - fullProfitPersonal).toFixed(2))
    : 0;

  function applySmartProfitSplit(profitRatioToPersonal: 0.5 | 1) {
    if (!businessAccount || !personalAccount || !hasValidSale) return;
    const personalAmt = Number(
      (projectedProfit * profitRatioToPersonal).toFixed(2),
    );
    const businessAmt = Number((numSale - personalAmt).toFixed(2));
    if (personalAmt <= 0 || businessAmt <= 0) return;

    setSplitSale(true);
    setSaleSplits([
      {
        id: `ss-biz-${Date.now()}`,
        accountId: businessAccount.id,
        amount: String(businessAmt),
      },
      {
        id: `ss-per-${Date.now()}`,
        accountId: personalAccount.id,
        amount: String(personalAmt),
      },
    ]);
  }

  function enableManualSplit() {
    if (matchingAccounts.length < 2) return;
    const first =
      matchingAccounts.find((a) => a.id === saleAccountId) ??
      matchingAccounts[0];
    const second =
      matchingAccounts.find((a) => a.id !== first.id) ?? matchingAccounts[1];
    setSplitSale(true);
    setSaleSplits([
      { id: `ss-1-${Date.now()}`, accountId: first.id, amount: "" },
      { id: `ss-2-${Date.now()}`, accountId: second.id, amount: "" },
    ]);
  }

  function disableSplit() {
    if (saleSplits[0]?.accountId) {
      setSaleAccountId(saleSplits[0].accountId);
    }
    setSplitSale(false);
    setSaleSplits([]);
  }

  function updateSplitRow(
    id: string,
    field: "accountId" | "amount",
    value: string,
  ) {
    setSaleSplits((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [field]: value } : row)),
    );
  }

  function fillRemainderIntoRow(id: string) {
    if (!hasValidSale) return;
    const othersSum = saleSplits.reduce((sum, row) => {
      if (row.id === id) return sum;
      const n = Number(row.amount);
      return sum + (Number.isFinite(n) && n > 0 ? n : 0);
    }, 0);
    const rem = Number(Math.max(0, numSale - othersSum).toFixed(2));
    if (rem > 0) {
      updateSplitRow(id, "amount", String(rem));
    }
  }

  function addSplitRow() {
    const used = new Set(saleSplits.map((r) => r.accountId));
    const nextAcc =
      matchingAccounts.find((a) => !used.has(a.id)) ?? matchingAccounts[0];
    if (!nextAcc) return;
    setSaleSplits((prev) => [
      ...prev,
      {
        id: `ss-${Date.now()}-${Math.random()}`,
        accountId: nextAcc.id,
        amount: "",
      },
    ]);
  }

  function removeSplitRow(id: string) {
    setSaleSplits((prev) => {
      const next = prev.filter((r) => r.id !== id);
      if (next.length < 2) {
        setSplitSale(false);
        return [];
      }
      return next;
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!item) return;
    setError(null);

    if (!hasValidSale) {
      setError("Ingresa un precio de venta mayor a 0.");
      return;
    }
    if (qtyToSell < 1 || qtyToSell > maxQty) {
      setError(`Solo quedan ${maxQty} unidad(es) disponibles para vender.`);
      return;
    }

    let cleanedSplits: Array<{ accountId: string; amount: number }> = [];
    if (splitSale) {
      cleanedSplits = saleSplits
        .filter((r) => r.accountId && Number(r.amount) > 0)
        .map((r) => ({
          accountId: r.accountId,
          amount: Number(Number(r.amount).toFixed(2)),
        }));
      if (cleanedSplits.length === 0) {
        setError("Ingresa el monto recibido en cada cuenta.");
        return;
      }
      const totalSplit = Number(
        cleanedSplits.reduce((s, r) => s + r.amount, 0).toFixed(2),
      );
      if (Math.abs(totalSplit - numSale) > 0.01) {
        setError(
          `La suma del cobro dividido (${formatMoney(totalSplit, item.currency)}) debe coincidir con el precio de venta (${formatMoney(numSale, item.currency)}).`,
        );
        return;
      }
    } else if (!saleAccountId) {
      setError("Selecciona la cuenta donde entró el pago.");
      return;
    }

    if (includeDelivery && safeDelivery <= 0) {
      setError("Ingresa el monto del costo de entrega o desmarca la casilla.");
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch(`/resale/${item.id}/sell`, {
        method: "POST",
        body: JSON.stringify({
          quantity: qtyToSell,
          salePrice: Number(numSale.toFixed(2)),
          ...(splitSale
            ? { paymentSplits: cleanedSplits }
            : { saleAccountId }),
          ...(buyerName.trim() ? { buyerName: buyerName.trim() } : {}),
          ...(notes.trim() ? { notes: notes.trim() } : {}),
          ...(saleDateValue
            ? { saleDate: new Date(saleDateValue).toISOString() }
            : {}),
          ...(includeDelivery && safeDelivery > 0
            ? {
                deliveryCost: {
                  amount: Number(safeDelivery.toFixed(2)),
                  accountId: deliveryAccountId,
                  description: deliveryDesc.trim() || "Pasajes entrega",
                },
              }
            : {}),
        }),
      });
      const remainingAfter = maxQty - qtyToSell;
      const splitSuffix =
        splitSale && cleanedSplits.length > 1
          ? ` (repartido en ${cleanedSplits.length} cuentas)`
          : "";
      onSold(
        isMultiUnit
          ? `¡Venta de ${qtyToSell}x "${item.name}" registrada${splitSuffix}! Ganancia: ${projectedProfit >= 0 ? "+" : ""}${formatMoney(projectedProfit, item.currency)}${remainingAfter > 0 ? ` · Quedan ${remainingAfter} en stock.` : " · Lote vendido por completo."}`
          : `¡"${item.name}" vendido${splitSuffix}! Ganancia neta real: ${projectedProfit >= 0 ? "+" : ""}${formatMoney(projectedProfit, item.currency)}.`,
      );
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo registrar la venta.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-800 bg-[#121826] p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-white">Registrar venta</h2>
            <p className="text-xs text-slate-400">
              {item.name} ·{" "}
              {isMultiUnit ? (
                <>
                  Stock disponible:{" "}
                  <span className="font-semibold text-sky-300">
                    {item.remainingQuantity} de {item.quantity}
                  </span>{" "}
                  · Costo c/u:{" "}
                  <span className="font-semibold text-amber-300">
                    {formatMoney(item.unitCost, item.currency)}
                  </span>
                </>
              ) : (
                <>
                  Invertido hasta hoy:{" "}
                  <span className="font-semibold text-amber-300">
                    {formatMoney(item.lotBaseCost, item.currency)}
                  </span>
                </>
              )}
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
          {/* Quantity picker for multi-unit lots */}
          {isMultiUnit && (
            <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-sky-200">
                  ¿Cuántas unidades estás vendiendo ahora?
                </label>
                <span className="text-[11px] text-sky-300">
                  Disponibles: {maxQty}
                </span>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  step="1"
                  min="1"
                  max={maxQty}
                  required
                  value={sellQuantity}
                  onChange={(e) => setSellQuantity(e.target.value)}
                  className="w-24 rounded-lg border border-sky-500/40 bg-slate-950 px-3 py-1.5 text-sm font-bold text-white outline-none focus:border-emerald-500"
                />

                {[1, 2, 3]
                  .filter((n) => n < maxQty)
                  .map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setSellQuantity(String(n))}
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                        qtyToSell === n
                          ? "bg-sky-400 text-slate-950"
                          : "border border-slate-700 bg-slate-900 text-slate-300 hover:text-white"
                      }`}
                    >
                      {n} unid.
                    </button>
                  ))}

                {maxQty > 1 && (
                  <button
                    type="button"
                    onClick={() => setSellQuantity(String(maxQty))}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                      qtyToSell === maxQty
                        ? "bg-emerald-500 text-slate-950"
                        : "border border-slate-700 bg-slate-900 text-slate-300 hover:text-white"
                    }`}
                  >
                    Todas ({maxQty})
                  </button>
                )}
              </div>
            </div>
          )}

          <div className={`grid gap-3 ${splitSale ? "" : "sm:grid-cols-2"}`}>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                {qtyToSell > 1
                  ? `Monto total cobrado por ${qtyToSell} unid. (${item.currency === "USD" ? "USD" : "Bs"})`
                  : `Precio de venta (${item.currency === "USD" ? "USD" : "Bs"})`}
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                autoFocus
                value={salePrice}
                onChange={(e) => setSalePrice(e.target.value)}
                placeholder={isMultiUnit ? "Ej. 450.00" : "Ej. 1550.00"}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-base font-bold text-white outline-none focus:border-emerald-500"
              />
              {qtyToSell > 1 && hasValidSale && (
                <p className="mt-1 text-[11px] text-slate-400">
                  Equivale a{" "}
                  <span className="font-semibold text-sky-300">
                    {formatMoney(unitSalePreview, item.currency)} c/u
                  </span>
                </p>
              )}
            </div>

            {!splitSale && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Cuenta donde entra el dinero
                </label>
                <select
                  value={saleAccountId}
                  required
                  onChange={(e) => setSaleAccountId(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
                >
                  {matchingAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({formatMoney(acc.currentBalance, acc.currency)})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* 1-Click Smart Profit-Split Rule when user has Business Capital + Personal accounts */}
          {canSmartProfitSplit &&
            halfProfitBusiness > 0 &&
            halfProfitPersonal > 0 && (
              <div className="space-y-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5">
                <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-200">
                  <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
                  Reparto inteligente de capital y ganancia (1 clic):
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => applySmartProfitSplit(0.5)}
                    className="rounded-xl border border-emerald-500/40 bg-slate-950/75 px-3 py-2 text-left transition hover:border-emerald-400"
                  >
                    <p className="text-[11px] font-bold text-white">
                      Reinversión 50/50 (recomendado)
                    </p>
                    <p className="mt-0.5 text-[10px] text-slate-300">
                      <strong className="text-amber-300">
                        {formatMoney(halfProfitBusiness, item.currency)}
                      </strong>{" "}
                      → {businessAccount!.name}
                      <br />
                      <strong className="text-emerald-300">
                        {formatMoney(halfProfitPersonal, item.currency)}
                      </strong>{" "}
                      → {personalAccount!.name}
                    </p>
                  </button>

                  {fullProfitBusiness > 0 && fullProfitPersonal > 0 && (
                    <button
                      type="button"
                      onClick={() => applySmartProfitSplit(1)}
                      className="rounded-xl border border-slate-700 bg-slate-950/75 px-3 py-2 text-left transition hover:border-emerald-500/50"
                    >
                      <p className="text-[11px] font-bold text-white">
                        100% ganancia a tu cuenta personal
                      </p>
                      <p className="mt-0.5 text-[10px] text-slate-300">
                        <strong className="text-amber-300">
                          {formatMoney(fullProfitBusiness, item.currency)}
                        </strong>{" "}
                        → {businessAccount!.name}
                        <br />
                        <strong className="text-emerald-300">
                          {formatMoney(fullProfitPersonal, item.currency)}
                        </strong>{" "}
                        → {personalAccount!.name}
                      </p>
                    </button>
                  )}
                </div>
              </div>
            )}

          {/* Split Receipt Section (Efectivo + QR / Profit Split) */}
          {matchingAccounts.length >= 2 && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Split className="h-4 w-4 text-sky-400" />
                  <div>
                    <p className="text-xs font-semibold text-white">
                      Cobro dividido (ej. Efectivo + QR o reparto a negocio)
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Ingresa el dinero en 2 o más cuentas de la misma moneda.
                    </p>
                  </div>
                </div>
                {splitSale ? (
                  <button
                    type="button"
                    onClick={disableSplit}
                    className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-slate-800"
                  >
                    1 sola cuenta
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={enableManualSplit}
                    className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-xs font-semibold text-sky-300 hover:bg-sky-500/20"
                  >
                    <Split className="h-3.5 w-3.5" />
                    Dividir cobro
                  </button>
                )}
              </div>

              {splitSale && (
                <div className="mt-3 space-y-2.5 border-t border-slate-800 pt-3">
                  {saleSplits.map((row, idx) => (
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
                        {matchingAccounts.map((acc) => (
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
                        placeholder={idx === 0 ? "Ej. 1000.00" : "Ej. 550.00"}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-bold text-white outline-none focus:border-emerald-500 sm:col-span-3"
                      />

                      <div className="flex items-center justify-end gap-1 sm:col-span-3">
                        {hasValidSale && !splitMatches && (
                          <button
                            type="button"
                            onClick={() => fillRemainderIntoRow(row.id)}
                            className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[10px] font-semibold text-emerald-300 hover:bg-emerald-500/20"
                          >
                            Resto
                          </button>
                        )}
                        {saleSplits.length > 2 && (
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
                    {saleSplits.length < matchingAccounts.length ? (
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

                    {hasValidSale && (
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
                            Cuadra exacto ({formatMoney(splitSum, item.currency)})
                          </>
                        ) : splitRemaining > 0 ? (
                          `Faltan asignar ${formatMoney(splitRemaining, item.currency)}`
                        ) : (
                          `Te pasaste por ${formatMoney(Math.abs(splitRemaining), item.currency)}`
                        )}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Optional delivery cost right during sale */}
          <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
            <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-slate-200">
              <input
                type="checkbox"
                checked={includeDelivery}
                onChange={(e) => setIncludeDelivery(e.target.checked)}
                className="h-4 w-4 accent-emerald-500"
              />
              ¿Gastaste en pasajes o envío para entregar esta venta?
            </label>

            {includeDelivery && (
              <div className="grid gap-2 sm:grid-cols-3">
                <input
                  type="text"
                  value={deliveryDesc}
                  onChange={(e) => setDeliveryDesc(e.target.value)}
                  placeholder="Pasajes entrega"
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500"
                />
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={deliveryAmount}
                  onChange={(e) => setDeliveryAmount(e.target.value)}
                  placeholder="10.00"
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500"
                />
                <select
                  value={deliveryAccountId}
                  onChange={(e) => setDeliveryAccountId(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white outline-none focus:border-emerald-500"
                >
                  {matchingAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Live profit preview */}
          {hasValidSale && (
            <div
              className={`rounded-xl border p-4 ${
                projectedProfit >= 0
                  ? "border-emerald-500/40 bg-emerald-500/10"
                  : "border-rose-500/40 bg-rose-500/10"
              }`}
            >
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>
                  {isMultiUnit
                    ? `Costo asignado (${qtyToSell} unid.${safeDelivery > 0 ? " + entrega" : ""}):`
                    : "Capital recuperado (Compra + Costos):"}
                </span>
                <span>{formatMoney(finalCostForThisSale, item.currency)}</span>
              </div>
              <div className="mt-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
                  <TrendingUp className="h-4 w-4 text-emerald-400" />
                  Ganancia neta de esta venta:
                </span>
                <span
                  className={`text-lg font-bold ${
                    projectedProfit >= 0 ? "text-emerald-400" : "text-rose-400"
                  }`}
                >
                  {projectedProfit >= 0 ? "+" : ""}
                  {formatMoney(projectedProfit, item.currency)} ({projectedRoi}%)
                </span>
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Fecha y hora de venta
              </label>
              <input
                type="datetime-local"
                value={saleDateValue}
                onChange={(e) => setSaleDateValue(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Comprador (opcional)
              </label>
              <input
                type="text"
                maxLength={100}
                value={buyerName}
                onChange={(e) => setBuyerName(e.target.value)}
                placeholder="Ej. Carlos / Facebook"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Nota de venta (opcional)
              </label>
              <input
                type="text"
                maxLength={300}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ej. Pagó parte QR y efectivo"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
              />
            </div>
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
              className="rounded-lg bg-emerald-500 px-5 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              {submitting
                ? "Registrando venta..."
                : isMultiUnit
                  ? `Confirmar venta (${qtyToSell}x)`
                  : "Confirmar venta"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
