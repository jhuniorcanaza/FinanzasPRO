"use client";

import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from "react";
import {
  ArrowLeftRight,
  CheckCircle2,
  ImagePlus,
  Loader2,
  Package,
  Plus,
  Sparkles,
  Split,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatMoney, toLocalDateTimeInput } from "@/lib/format";
import { uploadResalePhoto } from "@/lib/storage";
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

type TradeInCashMode = "RECEIVE" | "EVEN" | "PAY";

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

  // Mode: normal cash sale vs. Permuta / Parte de pago (Trade-In)
  const [isTradeIn, setIsTradeIn] = useState(false);
  const [tradeInCashMode, setTradeInCashMode] =
    useState<TradeInCashMode>("RECEIVE");
  const [tradeInName, setTradeInName] = useState("");
  const [tradeInValue, setTradeInValue] = useState("");
  const [tradeInQty, setTradeInQty] = useState("1");
  const [tradeInStatus, setTradeInStatus] = useState<
    "IN_STOCK" | "IN_REPAIR" | "RESERVED"
  >("IN_STOCK");
  const [tradeInNotes, setTradeInNotes] = useState("");
  const [tradeInImageUrl, setTradeInImageUrl] = useState<string | null>(null);
  const [uploadingTradePhoto, setUploadingTradePhoto] = useState(false);

  // Cash side (for normal sale -> salePrice; for tradeIn RECEIVE -> cash received; for tradeIn PAY -> cash paid extra)
  const [sellQuantity, setSellQuantity] = useState("1");
  const [salePrice, setSalePrice] = useState("");
  const [tradeInCashAmount, setTradeInCashAmount] = useState("");
  const [saleAccountId, setSaleAccountId] = useState("");
  const [splitCash, setSplitCash] = useState(false);
  const [cashSplits, setCashSplits] = useState<SaleSplitDraft[]>([]);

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
    setIsTradeIn(false);
    setTradeInCashMode("RECEIVE");
    setTradeInName("");
    setTradeInValue("");
    setTradeInQty("1");
    setTradeInStatus("IN_STOCK");
    setTradeInNotes("");
    setTradeInImageUrl(null);
    setSellQuantity("1");
    setSalePrice("");
    setTradeInCashAmount("");
    setSplitCash(false);
    setCashSplits([]);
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

  const numNormalSale = Number(salePrice);
  const numTradeInVal = Number(tradeInValue);
  const safeTradeInVal =
    Number.isFinite(numTradeInVal) && numTradeInVal > 0 ? numTradeInVal : 0;
  const numTradeCash = Number(tradeInCashAmount);
  const safeTradeCash =
    Number.isFinite(numTradeCash) && numTradeCash > 0 ? numTradeCash : 0;

  // Cash amount that actually moves in/out of accounts
  const cashMovingAmount = !isTradeIn
    ? Number.isFinite(numNormalSale) && numNormalSale > 0
      ? numNormalSale
      : 0
    : tradeInCashMode === "EVEN"
      ? 0
      : safeTradeCash;

  // Realized total sale value of the item being sold
  const effectiveSaleValue = !isTradeIn
    ? cashMovingAmount
    : tradeInCashMode === "RECEIVE"
      ? Number((safeTradeInVal + safeTradeCash).toFixed(2))
      : tradeInCashMode === "EVEN"
        ? safeTradeInVal
        : Number((safeTradeInVal - safeTradeCash).toFixed(2));

  const hasValidDeal = !isTradeIn
    ? cashMovingAmount > 0
    : safeTradeInVal > 0 &&
      effectiveSaleValue > 0 &&
      (tradeInCashMode === "EVEN" || safeTradeCash > 0);

  const numDelivery = includeDelivery ? Number(deliveryAmount) : 0;
  const safeDelivery =
    Number.isFinite(numDelivery) && numDelivery > 0 ? numDelivery : 0;

  const allocatedCostForThisSale = item
    ? qtyToSell >= maxQty
      ? item.remainingCapitalInStock
      : Number(((item.lotBaseCost * qtyToSell) / item.quantity).toFixed(2))
    : 0;

  const finalCostForThisSale = Number(
    (allocatedCostForThisSale + safeDelivery).toFixed(2),
  );
  const unitSalePreview = hasValidDeal
    ? Number((effectiveSaleValue / qtyToSell).toFixed(2))
    : 0;
  const projectedProfit = hasValidDeal
    ? Number((effectiveSaleValue - finalCostForThisSale).toFixed(2))
    : 0;
  const projectedRoi =
    hasValidDeal && finalCostForThisSale > 0
      ? Number(((projectedProfit / finalCostForThisSale) * 100).toFixed(1))
      : 0;

  const splitSum = useMemo(
    () =>
      Number(
        cashSplits
          .reduce((sum, r) => {
            const n = Number(r.amount);
            return sum + (Number.isFinite(n) && n > 0 ? n : 0);
          }, 0)
          .toFixed(2),
      ),
    [cashSplits],
  );
  const splitRemaining =
    cashMovingAmount > 0
      ? Number((cashMovingAmount - splitSum).toFixed(2))
      : 0;
  const splitMatches =
    cashMovingAmount > 0 && Math.abs(splitRemaining) <= 0.01;

  if (!item) return null;

  // 1-click smart profit-split rule (normal sales only — clear capital vs. profit split)
  const canSmartProfitSplit =
    !isTradeIn &&
    hasValidDeal &&
    projectedProfit > 0 &&
    Boolean(businessAccount) &&
    Boolean(personalAccount);

  const halfProfitPersonal = canSmartProfitSplit
    ? Number((projectedProfit * 0.5).toFixed(2))
    : 0;
  const halfProfitBusiness = canSmartProfitSplit
    ? Number((cashMovingAmount - halfProfitPersonal).toFixed(2))
    : 0;
  const fullProfitPersonal = canSmartProfitSplit
    ? Number(projectedProfit.toFixed(2))
    : 0;
  const fullProfitBusiness = canSmartProfitSplit
    ? Number((cashMovingAmount - fullProfitPersonal).toFixed(2))
    : 0;

  const isPayingExtra = isTradeIn && tradeInCashMode === "PAY";
  const needsCashAccounts =
    !isTradeIn || tradeInCashMode === "RECEIVE" || tradeInCashMode === "PAY";

  async function handleTradePhotoChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploadingTradePhoto(true);
    try {
      const url = await uploadResalePhoto(file);
      setTradeInImageUrl(url);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo subir la foto.",
      );
    } finally {
      setUploadingTradePhoto(false);
      e.target.value = "";
    }
  }

  function applySmartProfitSplit(profitRatioToPersonal: 0.5 | 1) {
    if (!businessAccount || !personalAccount || cashMovingAmount <= 0) return;
    const personalAmt = Number(
      (projectedProfit * profitRatioToPersonal).toFixed(2),
    );
    const businessAmt = Number((cashMovingAmount - personalAmt).toFixed(2));
    if (personalAmt <= 0 || businessAmt <= 0) return;

    setSplitCash(true);
    setCashSplits([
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
    setSplitCash(true);
    setCashSplits([
      { id: `ss-1-${Date.now()}`, accountId: first.id, amount: "" },
      { id: `ss-2-${Date.now()}`, accountId: second.id, amount: "" },
    ]);
  }

  function disableSplit() {
    if (cashSplits[0]?.accountId) {
      setSaleAccountId(cashSplits[0].accountId);
    }
    setSplitCash(false);
    setCashSplits([]);
  }

  function updateSplitRow(
    id: string,
    field: "accountId" | "amount",
    value: string,
  ) {
    setCashSplits((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [field]: value } : row)),
    );
  }

  function fillRemainderIntoRow(id: string) {
    if (cashMovingAmount <= 0) return;
    const othersSum = cashSplits.reduce((sum, row) => {
      if (row.id === id) return sum;
      const n = Number(row.amount);
      return sum + (Number.isFinite(n) && n > 0 ? n : 0);
    }, 0);
    const rem = Number(Math.max(0, cashMovingAmount - othersSum).toFixed(2));
    if (rem > 0) {
      updateSplitRow(id, "amount", String(rem));
    }
  }

  function addSplitRow() {
    const used = new Set(cashSplits.map((r) => r.accountId));
    const nextAcc =
      matchingAccounts.find((a) => !used.has(a.id)) ?? matchingAccounts[0];
    if (!nextAcc) return;
    setCashSplits((prev) => [
      ...prev,
      {
        id: `ss-${Date.now()}-${Math.random()}`,
        accountId: nextAcc.id,
        amount: "",
      },
    ]);
  }

  function removeSplitRow(id: string) {
    setCashSplits((prev) => {
      const next = prev.filter((r) => r.id !== id);
      if (next.length < 2) {
        setSplitCash(false);
        return [];
      }
      return next;
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!item) return;
    setError(null);

    if (qtyToSell < 1 || qtyToSell > maxQty) {
      setError(`Solo quedan ${maxQty} unidad(es) disponibles para vender.`);
      return;
    }

    if (isTradeIn) {
      if (tradeInName.trim().length < 2) {
        setError("Escribe el nombre del producto que recibes en permuta.");
        return;
      }
      if (safeTradeInVal <= 0) {
        setError("Ingresa el valor acordado del producto que recibes.");
        return;
      }
      if (tradeInCashMode === "RECEIVE" && safeTradeCash <= 0) {
        setError(
          'Ingresa cuánto dinero te aumenta el cliente (o elige "Mano a mano").',
        );
        return;
      }
      if (tradeInCashMode === "PAY") {
        if (safeTradeCash <= 0) {
          setError("Ingresa cuánto dinero aumentas de tu bolsillo.");
          return;
        }
        if (safeTradeCash >= safeTradeInVal) {
          setError(
            "El valor del equipo que recibes debe ser mayor al dinero que aumentas.",
          );
          return;
        }
      }
    } else if (cashMovingAmount <= 0) {
      setError("Ingresa un precio de venta mayor a 0.");
      return;
    }

    let cleanedSplits: Array<{ accountId: string; amount: number }> = [];
    if (needsCashAccounts && cashMovingAmount > 0) {
      if (splitCash) {
        cleanedSplits = cashSplits
          .filter((r) => r.accountId && Number(r.amount) > 0)
          .map((r) => ({
            accountId: r.accountId,
            amount: Number(Number(r.amount).toFixed(2)),
          }));
        if (cleanedSplits.length === 0) {
          setError("Ingresa el monto correspondiente en cada cuenta.");
          return;
        }
        const totalSplit = Number(
          cleanedSplits.reduce((s, r) => s + r.amount, 0).toFixed(2),
        );
        if (Math.abs(totalSplit - cashMovingAmount) > 0.01) {
          setError(
            `La suma dividida (${formatMoney(totalSplit, item.currency)}) debe coincidir con el monto en dinero (${formatMoney(cashMovingAmount, item.currency)}).`,
          );
          return;
        }
      } else if (!saleAccountId) {
        setError(
          isPayingExtra
            ? "Selecciona la cuenta desde donde pagas tu aumento."
            : "Selecciona la cuenta donde entró el pago.",
        );
        return;
      }
    }

    if (includeDelivery && safeDelivery <= 0) {
      setError("Ingresa el monto del costo de entrega o desmarca la casilla.");
      return;
    }

    const parsedTradeQty = Math.max(1, Math.floor(Number(tradeInQty) || 1));

    const payload: Record<string, unknown> = {
      quantity: qtyToSell,
      salePrice: Number(effectiveSaleValue.toFixed(2)),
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
    };

    if (isTradeIn) {
      payload.tradeIn = {
        name: tradeInName.trim(),
        value: Number(safeTradeInVal.toFixed(2)),
        quantity: parsedTradeQty,
        status: tradeInStatus,
        ...(tradeInImageUrl ? { imageUrl: tradeInImageUrl } : {}),
        ...(tradeInNotes.trim() ? { notes: tradeInNotes.trim() } : {}),
      };
      payload.tradeInCashMode = tradeInCashMode;

      if (tradeInCashMode === "RECEIVE") {
        if (splitCash) {
          payload.paymentSplits = cleanedSplits;
        } else {
          payload.saleAccountId = saleAccountId;
        }
      } else if (tradeInCashMode === "PAY") {
        payload.cashPaidExtra = Number(safeTradeCash.toFixed(2));
        if (splitCash) {
          payload.cashPaidSplits = cleanedSplits;
        } else {
          payload.cashPaidAccountId = saleAccountId;
        }
      }
    } else {
      if (splitCash) {
        payload.paymentSplits = cleanedSplits;
      } else {
        payload.saleAccountId = saleAccountId;
      }
    }

    setSubmitting(true);
    try {
      await apiFetch(`/resale/${item.id}/sell`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const remainingAfter = maxQty - qtyToSell;
      if (isTradeIn) {
        onSold(
          `¡Permuta registrada! "${tradeInName.trim()}" entró a tu stock por ${formatMoney(safeTradeInVal, item.currency)} · Ganancia en "${item.name}": ${projectedProfit >= 0 ? "+" : ""}${formatMoney(projectedProfit, item.currency)}.`,
        );
      } else {
        const splitSuffix =
          splitCash && cleanedSplits.length > 1
            ? ` (en ${cleanedSplits.length} cuentas)`
            : "";
        onSold(
          isMultiUnit
            ? `¡Venta de ${qtyToSell}x "${item.name}" registrada${splitSuffix}! Ganancia: ${projectedProfit >= 0 ? "+" : ""}${formatMoney(projectedProfit, item.currency)}${remainingAfter > 0 ? ` · Quedan ${remainingAfter} en stock.` : " · Lote vendido por completo."}`
            : `¡"${item.name}" vendido${splitSuffix}! Ganancia neta real: ${projectedProfit >= 0 ? "+" : ""}${formatMoney(projectedProfit, item.currency)}.`,
        );
      }
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo registrar la operación.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-800 bg-[#121826] p-5 shadow-2xl sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-white">
              {isTradeIn ? "Registrar permuta / parte de pago" : "Registrar venta"}
            </h2>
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

        {/* Mode Switch: Venta normal vs. Permuta / Parte de pago */}
        <div className="mb-4 grid grid-cols-2 gap-1.5 rounded-xl border border-slate-800 bg-slate-950 p-1">
          <button
            type="button"
            onClick={() => {
              setIsTradeIn(false);
              setError(null);
            }}
            className={`rounded-lg px-3 py-2 text-xs font-bold transition ${
              !isTradeIn
                ? "bg-emerald-500 text-slate-950"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Venta normal (dinero)
          </button>
          <button
            type="button"
            onClick={() => {
              setIsTradeIn(true);
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${
              isTradeIn
                ? "bg-violet-500 text-white preserve-white"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            Permuta / Parte de pago
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Quantity picker for multi-unit lots */}
          {isMultiUnit && (
            <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-sky-200">
                  ¿Cuántas unidades estás entregando ahora?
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

          {/* TRADE-IN RECEIVED PRODUCT SECTION */}
          {isTradeIn && (
            <div className="space-y-3 rounded-xl border border-violet-500/35 bg-violet-500/10 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-xs font-bold text-violet-200">
                  <Package className="h-4 w-4 text-violet-400" />
                  Equipo que recibes en permuta (entra directo a tu stock)
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-12">
                <div className="sm:col-span-7">
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Nombre del equipo recibido
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={tradeInName}
                    onChange={(e) => setTradeInName(e.target.value)}
                    placeholder="Ej. Mando PlayStation 5"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-violet-400"
                  />
                </div>

                <div className="sm:col-span-5">
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Valor de toma ({item.currency === "USD" ? "USD" : "Bs"})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={tradeInValue}
                    onChange={(e) => setTradeInValue(e.target.value)}
                    placeholder="Ej. 550.00"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-bold text-white outline-none focus:border-violet-400"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-12">
                <div className="sm:col-span-3">
                  <label className="mb-1 block text-[11px] font-medium text-slate-300">
                    Cantidad
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="1"
                    max="10000"
                    value={tradeInQty}
                    onChange={(e) => setTradeInQty(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-bold text-white outline-none focus:border-violet-400"
                  />
                </div>

                <div className="sm:col-span-5">
                  <label className="mb-1 block text-[11px] font-medium text-slate-300">
                    Estado al entrar a stock
                  </label>
                  <select
                    value={tradeInStatus}
                    onChange={(e) =>
                      setTradeInStatus(
                        e.target.value as "IN_STOCK" | "IN_REPAIR" | "RESERVED",
                      )
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white outline-none focus:border-violet-400"
                  >
                    <option value="IN_STOCK">En stock (Listo para vender)</option>
                    <option value="IN_REPAIR">En reparación / limpieza</option>
                    <option value="RESERVED">Reservado</option>
                  </select>
                </div>

                <div className="flex items-end sm:col-span-4">
                  <label className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-violet-400">
                    {uploadingTradePhoto ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-400" />
                    ) : (
                      <ImagePlus className="h-3.5 w-3.5 text-violet-400" />
                    )}
                    {tradeInImageUrl ? "Foto lista ✓" : "Foto (opc.)"}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={uploadingTradePhoto}
                      onChange={handleTradePhotoChange}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div>
                <input
                  type="text"
                  maxLength={300}
                  value={tradeInNotes}
                  onChange={(e) => setTradeInNotes(e.target.value)}
                  placeholder="Estado / detalles del equipo recibido (opcional)"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white outline-none focus:border-violet-400"
                />
              </div>

              {/* Cash Direction inside Trade-In */}
              <div className="border-t border-violet-500/25 pt-3">
                <p className="mb-2 text-[11px] font-semibold text-violet-200">
                  ¿Cómo fue la diferencia en dinero?
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: "RECEIVE", label: "Cliente aumenta" },
                      { id: "EVEN", label: "Mano a mano (0)" },
                      { id: "PAY", label: "Yo aumento" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setTradeInCashMode(opt.id);
                        if (opt.id === "EVEN") {
                          setTradeInCashAmount("");
                          setSplitCash(false);
                          setCashSplits([]);
                        }
                      }}
                      className={`rounded-lg border px-2 py-1.5 text-[11px] font-bold transition ${
                        tradeInCashMode === opt.id
                          ? "border-violet-400 bg-violet-500/25 text-white"
                          : "border-slate-700 bg-slate-950 text-slate-400 hover:text-white"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* CASH AMOUNT & SINGLE ACCOUNT PICKER */}
          {needsCashAccounts && (
            <div className={`grid gap-3 ${splitCash ? "" : "sm:grid-cols-2"}`}>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  {!isTradeIn
                    ? qtyToSell > 1
                      ? `Monto total cobrado por ${qtyToSell} unid. (${item.currency === "USD" ? "USD" : "Bs"})`
                      : `Precio de venta (${item.currency === "USD" ? "USD" : "Bs"})`
                    : tradeInCashMode === "RECEIVE"
                      ? `Dinero que te aumenta el cliente (${item.currency === "USD" ? "USD" : "Bs"})`
                      : `Dinero que TÚ aumentas (${item.currency === "USD" ? "USD" : "Bs"})`}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  autoFocus={!isTradeIn}
                  value={isTradeIn ? tradeInCashAmount : salePrice}
                  onChange={(e) =>
                    isTradeIn
                      ? setTradeInCashAmount(e.target.value)
                      : setSalePrice(e.target.value)
                  }
                  placeholder={
                    isTradeIn
                      ? tradeInCashMode === "RECEIVE"
                        ? "Ej. 1350.00"
                        : "Ej. 700.00"
                      : isMultiUnit
                        ? "Ej. 450.00"
                        : "Ej. 1550.00"
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-base font-bold text-white outline-none focus:border-emerald-500"
                />
                {!isTradeIn && qtyToSell > 1 && hasValidDeal && (
                  <p className="mt-1 text-[11px] text-slate-400">
                    Equivale a{" "}
                    <span className="font-semibold text-sky-300">
                      {formatMoney(unitSalePreview, item.currency)} c/u
                    </span>
                  </p>
                )}
              </div>

              {!splitCash && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    {isPayingExtra
                      ? "Cuenta desde donde pagas tu aumento"
                      : "Cuenta donde entra el dinero"}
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
          )}

          {/* 1-Click Smart Profit-Split Rule (normal sales with Business Capital + Personal account) */}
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

          {/* Split Cash Section (works for BOTH normal sales AND permuta cash difference!) */}
          {needsCashAccounts && matchingAccounts.length >= 2 && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Split className="h-4 w-4 text-sky-400" />
                  <div>
                    <p className="text-xs font-semibold text-white">
                      {isPayingExtra
                        ? "¿Pagas tu aumento con 2 cuentas? (Efectivo + QR)"
                        : "¿Te pagaron mitad Efectivo y mitad QR? (2 cuentas)"}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Divide el monto en dinero entre 2 o más cuentas en{" "}
                      {item.currency === "USD" ? "USD" : "Bs"}.
                    </p>
                  </div>
                </div>
                {splitCash ? (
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
                    {isPayingExtra ? "Dividir pago" : "Dividir cobro"}
                  </button>
                )}
              </div>

              {splitCash && (
                <div className="mt-3 space-y-2.5 border-t border-slate-800 pt-3">
                  {cashSplits.map((row, idx) => (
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
                        placeholder={idx === 0 ? "Ej. 700.00" : "Ej. 650.00"}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-bold text-white outline-none focus:border-emerald-500 sm:col-span-3"
                      />

                      <div className="flex items-center justify-end gap-1 sm:col-span-3">
                        {cashMovingAmount > 0 && !splitMatches && (
                          <button
                            type="button"
                            onClick={() => fillRemainderIntoRow(row.id)}
                            className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[10px] font-semibold text-emerald-300 hover:bg-emerald-500/20"
                          >
                            Resto
                          </button>
                        )}
                        {cashSplits.length > 2 && (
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
                    {cashSplits.length < matchingAccounts.length ? (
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

                    {cashMovingAmount > 0 && (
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
                            {formatMoney(splitSum, item.currency)})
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
              ¿Gastaste en pasajes o envío para entregar esta operación?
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
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500"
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

          {/* Live profit & trade-in accounting preview */}
          {hasValidDeal && (
            <div
              className={`space-y-1.5 rounded-xl border p-4 ${
                projectedProfit >= 0
                  ? "border-emerald-500/40 bg-emerald-500/10"
                  : "border-rose-500/40 bg-rose-500/10"
              }`}
            >
              {isTradeIn && (
                <>
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span>
                      Entra a tu stock ({tradeInName.trim() || "Equipo recibido"}):
                    </span>
                    <span className="font-semibold text-violet-300">
                      {formatMoney(safeTradeInVal, item.currency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span>
                      {tradeInCashMode === "RECEIVE"
                        ? "Entra a tus cuentas (dinero real):"
                        : tradeInCashMode === "PAY"
                          ? "Sale de tus cuentas (tu aumento):"
                          : "Movimiento en bancos / efectivo:"}
                    </span>
                    <span
                      className={`font-semibold ${
                        tradeInCashMode === "RECEIVE"
                          ? "text-emerald-300"
                          : tradeInCashMode === "PAY"
                            ? "text-amber-300"
                            : "text-slate-300"
                      }`}
                    >
                      {tradeInCashMode === "RECEIVE"
                        ? `+${formatMoney(safeTradeCash, item.currency)}`
                        : tradeInCashMode === "PAY"
                          ? `-${formatMoney(safeTradeCash, item.currency)}`
                          : formatMoney(0, item.currency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span>Valor total realizado por &ldquo;{item.name}&rdquo;:</span>
                    <span className="font-bold text-white">
                      {formatMoney(effectiveSaleValue, item.currency)}
                    </span>
                  </div>
                </>
              )}

              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>
                  {isMultiUnit
                    ? `Costo asignado (${qtyToSell} unid.${safeDelivery > 0 ? " + entrega" : ""}):`
                    : "Costo invertido (Compra + Costos):"}
                </span>
                <span>{formatMoney(finalCostForThisSale, item.currency)}</span>
              </div>

              <div className="flex items-center justify-between border-t border-slate-800/60 pt-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
                  <TrendingUp className="h-4 w-4 text-emerald-400" />
                  Ganancia neta de esta operación:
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
                Fecha y hora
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
                Cliente (opcional)
              </label>
              <input
                type="text"
                maxLength={100}
                value={buyerName}
                onChange={(e) => setBuyerName(e.target.value)}
                placeholder="Ej. Carlos / Marketplace"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
              />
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
              disabled={submitting || uploadingTradePhoto}
              className={`rounded-lg px-5 py-2 text-sm font-semibold transition disabled:opacity-50 ${
                isTradeIn
                  ? "bg-violet-500 text-white preserve-white hover:bg-violet-400"
                  : "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
              }`}
            >
              {submitting
                ? "Registrando..."
                : isTradeIn
                  ? "Confirmar permuta"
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
