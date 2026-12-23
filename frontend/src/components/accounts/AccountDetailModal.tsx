"use client";

import { useEffect, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Loader2, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import {
  ACCOUNT_TYPE_LABELS,
  formatDateTime,
  formatMoney,
} from "@/lib/format";
import type { AccountDetailResponse } from "@/types/finance";
import { AccountIcon } from "./AccountIcon";

interface AccountDetailModalProps {
  accountId: string | null;
  privacyMode?: boolean;
  onClose: () => void;
}

export function AccountDetailModal({
  accountId,
  privacyMode = false,
  onClose,
}: AccountDetailModalProps) {
  const [data, setData] = useState<AccountDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!accountId) return;
    let active = true;
    setLoading(true);
    setError(null);
    apiFetch<AccountDetailResponse>(`/accounts/${accountId}`)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof Error
              ? err.message
              : "No se pudo cargar el detalle.",
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [accountId]);

  if (!accountId) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-800 bg-[#121826] p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">
            Movimientos de la cuenta
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {loading && (
          <div className="flex items-center justify-center py-12 text-slate-400">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" />
            Cargando movimientos...
          </div>
        )}

        {error && (
          <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
            {error}
          </p>
        )}

        {!loading && data && (
          <div className="space-y-5">
            <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-4">
              <div className="flex items-center gap-3">
                <div
                  className="flex h-11 w-11 items-center justify-center rounded-xl text-white"
                  style={{ backgroundColor: `${data.account.color}25` }}
                >
                  <span style={{ color: data.account.color }}>
                    <AccountIcon icon={data.account.icon} className="h-5 w-5" />
                  </span>
                </div>
                <div>
                  <p className="font-semibold text-white">
                    {data.account.name}
                  </p>
                  <p className="text-xs text-slate-400">
                    {ACCOUNT_TYPE_LABELS[data.account.type]} ·{" "}
                    {data.account.transactionCount}{" "}
                    {data.account.transactionCount === 1
                      ? "movimiento"
                      : "movimientos"}
                  </p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-[11px] text-slate-400">Saldo actual</p>
                <p className="text-lg font-bold text-white">
                  {formatMoney(
                    data.account.currentBalance,
                    data.account.currency,
                    privacyMode,
                  )}
                </p>
              </div>
            </div>

            {data.recentTransactions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-800 py-10 text-center text-sm text-slate-400">
                Aún no hay movimientos registrados en esta cuenta.
              </div>
            ) : (
              <div className="divide-y divide-slate-800/80 rounded-xl border border-slate-800 bg-slate-950/50">
                {data.recentTransactions.map((tx) => {
                  const isIn = tx.direction === "IN";
                  const shownAmount =
                    tx.type === "TRANSFER" &&
                    isIn &&
                    tx.destinationAmount !== null
                      ? tx.destinationAmount
                      : tx.amount;
                  const shownCurrency =
                    tx.type === "TRANSFER" && isIn && tx.destinationAccount
                      ? tx.destinationAccount.currency
                      : tx.currency;

                  return (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                            isIn
                              ? "bg-emerald-500/15 text-emerald-400"
                              : "bg-rose-500/15 text-rose-400"
                          }`}
                        >
                          {isIn ? (
                            <ArrowDownLeft className="h-4 w-4" />
                          ) : (
                            <ArrowUpRight className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-white">
                            {tx.description}
                          </p>
                          <p className="truncate text-xs text-slate-400">
                            {formatDateTime(tx.date)}
                            {tx.notes ? ` · ${tx.notes}` : ""}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 text-sm font-semibold ${
                          isIn ? "text-emerald-400" : "text-rose-400"
                        }`}
                      >
                        {isIn ? "+" : "-"}
                        {formatMoney(shownAmount, shownCurrency, privacyMode)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
