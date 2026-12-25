"use client";

import { useState } from "react";
import { ArrowLeftRight, Layers, Package, RotateCcw, Trash2, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatDateTime, formatMoney } from "@/lib/format";
import type { ResaleItem } from "@/types/finance";

interface ResaleDetailModalProps {
  item: ResaleItem | null;
  privacyMode?: boolean;
  onClose: () => void;
  onUpdated: (message: string) => void;
}

export function ResaleDetailModal({
  item,
  privacyMode = false,
  onClose,
  onUpdated,
}: ResaleDetailModalProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!item) return null;

  const isMultiUnit = item.quantity > 1;
  const sales = item.sales ?? [];

  async function handleRemoveExtraCost(txId: string) {
    if (!item) return;
    setBusyId(txId);
    setError(null);
    try {
      await apiFetch(`/resale/${item.id}/extra-costs/${txId}`, {
        method: "DELETE",
      });
      onUpdated("Costo extra eliminado y dinero devuelto a su cuenta.");
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo eliminar el costo.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleRevertSingleSale(saleId: string, qty: number) {
    if (!item) return;
    setBusyId(`sale-${saleId}`);
    setError(null);
    try {
      await apiFetch(`/resale/${item.id}/sales/${saleId}`, {
        method: "DELETE",
      });
      onUpdated(
        `Venta de ${qty}x "${item.name}" revertida; regresó al stock y se ajustaron tus cuentas.`,
      );
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo revertir la venta.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleRevertLegacySale() {
    if (!item) return;
    setBusyId("revert");
    setError(null);
    try {
      await apiFetch(`/resale/${item.id}/revert-sale`, { method: "POST" });
      onUpdated(`Venta de "${item.name}" revertida; regresó a En Stock.`);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo revertir la venta.",
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-800 bg-[#121826] p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">Ficha del producto</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5">
          {/* Header with photo */}
          <div className="flex flex-col gap-4 sm:flex-row">
            {item.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={item.imageUrl}
                alt={item.name}
                className="h-32 w-full rounded-xl border border-slate-800 object-cover sm:w-32"
              />
            ) : (
              <div className="flex h-32 w-full items-center justify-center rounded-xl border border-slate-800 bg-slate-950 text-slate-600 sm:w-32">
                <Package className="h-10 w-10" />
              </div>
            )}

            <div className="flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg font-bold text-white">{item.name}</h3>
                {isMultiUnit && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/35 bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-bold text-sky-300">
                    <Layers className="h-3 w-3" />
                    Stock: {item.remainingQuantity} / {item.quantity}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                Origen: {item.source || "Compra directa"} · Comprado:{" "}
                {formatDateTime(item.purchaseDate)}
              </p>
              <p className="text-xs text-slate-400">
                Tiempo en inventario:{" "}
                <span className="font-semibold text-slate-200">
                  {item.daysInStock}{" "}
                  {item.daysInStock === 1 ? "día" : "días"}
                </span>
                {isMultiUnit && (
                  <>
                    {" · "}Costo unitario:{" "}
                    <span className="font-semibold text-amber-300">
                      {formatMoney(item.unitCost, item.currency, privacyMode)} c/u
                    </span>
                  </>
                )}
              </p>
              {item.notes && (
                <p className="rounded-lg bg-slate-950/70 px-3 py-1.5 text-xs text-slate-300">
                  {item.notes}
                </p>
              )}
            </div>
          </div>

          {/* Financial breakdown */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <p className="text-[11px] text-slate-400">
                Compra{isMultiUnit ? ` (${item.quantity}x)` : ""}
              </p>
              <p className="mt-1 text-sm font-bold text-white">
                {formatMoney(item.purchasePrice, item.currency, privacyMode)}
              </p>
              {isMultiUnit && (
                <p className="text-[10px] text-slate-400">
                  {formatMoney(item.unitPurchasePrice, item.currency, privacyMode)} c/u
                </p>
              )}
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <p className="text-[11px] text-slate-400">Costos extra</p>
              <p className="mt-1 text-sm font-bold text-amber-300">
                {formatMoney(item.extraCostsTotal, item.currency, privacyMode)}
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <p className="text-[11px] text-slate-400">
                {item.remainingQuantity > 0
                  ? "Capital en stock"
                  : "Inversión total"}
              </p>
              <p className="mt-1 text-sm font-bold text-white">
                {formatMoney(
                  item.remainingQuantity > 0
                    ? item.remainingCapitalInStock
                    : item.totalInvested,
                  item.currency,
                  privacyMode,
                )}
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <p className="text-[11px] text-slate-400">
                {item.soldQuantity > 0 ? "Ganancia realizada" : "Estado"}
              </p>
              {item.soldQuantity > 0 && item.netProfit !== null ? (
                <p
                  className={`mt-1 text-sm font-bold ${
                    item.netProfit >= 0 ? "text-emerald-400" : "text-rose-400"
                  }`}
                >
                  {item.netProfit >= 0 ? "+" : ""}
                  {formatMoney(item.netProfit, item.currency, privacyMode)}{" "}
                  {item.roiPercent !== null ? `(${item.roiPercent}%)` : ""}
                </p>
              ) : (
                <p className="mt-1 text-sm font-semibold text-sky-400">
                  Sin vender
                </p>
              )}
            </div>
          </div>

          {error && (
            <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </p>
          )}

          {/* Sales history (each partial sale with its own profit & revert button!) */}
          {sales.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-semibold text-emerald-300">
                Ventas registradas ({sales.length} · {item.soldQuantity}/
                {item.quantity} unid. vendidas)
              </p>
              <div className="divide-y divide-slate-800/80 rounded-xl border border-emerald-500/25 bg-slate-950/60">
                {sales.map((sale, idx) => (
                  <div
                    key={sale.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                          {sale.quantity}x
                        </span>
                        {sale.isTradeIn && (
                          <span className="inline-flex items-center gap-1 rounded bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-bold text-violet-300">
                            <ArrowLeftRight className="h-2.5 w-2.5" />
                            Permuta
                          </span>
                        )}
                        <span className="text-xs font-semibold text-white">
                          {sale.isTradeIn ? "Operación" : "Vendido en"}{" "}
                          {formatMoney(sale.salePrice, sale.currency, privacyMode)}
                        </span>
                        {sale.quantity > 1 && (
                          <span className="text-[11px] text-slate-400">
                            (
                            {formatMoney(
                              sale.unitSalePrice,
                              sale.currency,
                              privacyMode,
                            )}{" "}
                            c/u)
                          </span>
                        )}
                      </div>
                      {sale.isTradeIn && (sale.tradeInValue ?? 0) > 0 && (
                        <p className="mt-1 inline-flex flex-wrap items-center gap-1.5 rounded-md border border-violet-500/25 bg-violet-500/10 px-2 py-0.5 text-[10px] font-medium text-violet-200">
                          <span>
                            Recibido en stock:{" "}
                            <strong>
                              {sale.tradeInItem?.name ?? "Equipo permutado"}
                            </strong>{" "}
                            (
                            {formatMoney(
                              sale.tradeInValue ?? 0,
                              sale.currency,
                              privacyMode,
                            )}
                            )
                          </span>
                          {(sale.cashPaidExtra ?? 0) > 0 ? (
                            <span className="text-amber-300">
                              · Aumentaste{" "}
                              {formatMoney(
                                sale.cashPaidExtra ?? 0,
                                sale.currency,
                                privacyMode,
                              )}
                            </span>
                          ) : (sale.cashReceived ?? 0) > 0 ? (
                            <span className="text-emerald-300">
                              · +
                              {formatMoney(
                                sale.cashReceived ?? 0,
                                sale.currency,
                                privacyMode,
                              )}{" "}
                              en dinero
                            </span>
                          ) : (
                            <span>· Mano a mano</span>
                          )}
                        </p>
                      )}
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {sale.paymentSplits && sale.paymentSplits.length > 1 ? (
                          <span className="inline-flex flex-wrap items-center gap-1">
                            {sale.paymentSplits.map((sp, spIdx) => (
                              <span key={`${sp.accountId}-${spIdx}`}>
                                {spIdx > 0 && " + "}
                                <span style={{ color: sp.color }}>
                                  {sp.accountName}
                                </span>{" "}
                                (
                                {formatMoney(
                                  sp.amount,
                                  sale.currency,
                                  privacyMode,
                                )}
                                )
                              </span>
                            ))}
                          </span>
                        ) : sale.saleAccount ? (
                          <span style={{ color: sale.saleAccount.color }}>
                            {sale.saleAccount.name}
                          </span>
                        ) : (
                          <span className="text-violet-300">
                            {(sale.cashPaidExtra ?? 0) > 0
                              ? "Permuta con aumento propio"
                              : "Permuta mano a mano (sin efectivo)"}
                          </span>
                        )}
                        {sale.buyerName ? ` · Compró: ${sale.buyerName}` : ""} ·{" "}
                        {formatDateTime(sale.saleDate)}
                        {sale.deliveryCost > 0
                          ? ` · Envío: -${formatMoney(sale.deliveryCost, sale.currency, privacyMode)}`
                          : ""}
                      </p>
                      {sale.notes && (
                        <p className="text-[11px] text-slate-500">
                          {sale.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2.5">
                      <div className="text-right">
                        <p
                          className={`text-xs font-bold ${
                            sale.netProfit >= 0
                              ? "text-emerald-400"
                              : "text-rose-400"
                          }`}
                        >
                          {sale.netProfit >= 0 ? "+" : ""}
                          {formatMoney(sale.netProfit, sale.currency, privacyMode)}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          ROI {sale.roiPercent}% · Venta #{sales.length - idx}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={busyId === `sale-${sale.id}`}
                        onClick={() =>
                          handleRevertSingleSale(sale.id, sale.quantity)
                        }
                        className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                        title="Revertir esta venta y devolver unidades al stock"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Linked bank movements */}
          <div>
            <p className="mb-2 text-xs font-semibold text-slate-300">
              Movimientos reales vinculados a tus cuentas ({item.transactions.length})
            </p>
            <div className="divide-y divide-slate-800/80 rounded-xl border border-slate-800 bg-slate-950/60">
              {item.transactions.map((tx) => {
                const isSale = tx.type === "RESALE_SALE";
                const isExtra = tx.type === "RESALE_EXTRA_COST";
                return (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-white">
                        {tx.description}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        <span style={{ color: tx.account.color }}>
                          {tx.account.name}
                        </span>{" "}
                        · {formatDateTime(tx.date)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className={`text-xs font-bold ${
                          isSale ? "text-emerald-400" : "text-amber-300"
                        }`}
                      >
                        {isSale ? "+" : "-"}
                        {formatMoney(tx.amount, tx.currency, privacyMode)}
                      </span>
                      {isExtra && (
                        <button
                          type="button"
                          disabled={busyId === tx.id}
                          onClick={() => handleRemoveExtraCost(tx.id)}
                          className="rounded p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                          title="Eliminar costo extra y reembolsar a la cuenta"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {item.status === "SOLD" && sales.length === 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={busyId === "revert"}
                onClick={handleRevertLegacySale}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {busyId === "revert"
                  ? "Revirtiendo venta..."
                  : "Revertir venta (regresar a stock)"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
