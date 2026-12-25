"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BadgeDollarSign,
  Box,
  CalendarDays,
  CheckCircle2,
  Download,
  Eye,
  Layers,
  Loader2,
  Package,
  Pencil,
  Plus,
  PlusCircle,
  Search,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { BuyItemModal } from "@/components/resale/BuyItemModal";
import { ExtraCostModal } from "@/components/resale/ExtraCostModal";
import { ResaleDetailModal } from "@/components/resale/ResaleDetailModal";
import { SellItemModal } from "@/components/resale/SellItemModal";
import { useUserProfile } from "@/components/UserProfileContext";
import { apiFetch, getCachedApi } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { exportInventoryExcel } from "@/lib/reports";
import { deleteResalePhotoByUrl } from "@/lib/storage";
import type {
  AccountsResponse,
  Currency,
  ResaleItem,
  ResaleResponse,
  ResaleStatus,
} from "@/types/finance";

const STATUS_TABS: Array<{
  value: "ALL" | "ACTIVE" | ResaleStatus;
  label: string;
}> = [
  { value: "ALL", label: "Todos" },
  { value: "ACTIVE", label: "Sin vender" },
  { value: "IN_STOCK", label: "En stock" },
  { value: "IN_REPAIR", label: "Reparación" },
  { value: "RESERVED", label: "Reservado" },
  { value: "SOLD", label: "Vendidos" },
];

const STATUS_BADGE: Record<
  ResaleStatus,
  { label: string; className: string }
> = {
  IN_STOCK: {
    label: "En stock",
    className: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  },
  IN_REPAIR: {
    label: "En reparación",
    className: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  },
  RESERVED: {
    label: "Reservado",
    className: "bg-violet-500/15 text-violet-300 border-violet-500/30",
  },
  SOLD: {
    label: "Vendido",
    className: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  },
};

export default function ResalePage() {
  const { profile, privacyMode, refreshShellStats, dataVersion } = useUserProfile();
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "ACTIVE" | ResaleStatus
  >("ALL");
  const [currency, setCurrency] = useState<Currency>("BOB");
  const [search, setSearch] = useState("");

  const [accountsRes, setAccountsRes] = useState<AccountsResponse | null>(() =>
    getCachedApi<AccountsResponse>("/accounts"),
  );
  const [resaleRes, setResaleRes] = useState<ResaleResponse | null>(() =>
    getCachedApi<ResaleResponse>("/resale?status=ALL&currency=BOB"),
  );
  const [loading, setLoading] = useState(
    () => !getCachedApi<ResaleResponse>("/resale?status=ALL&currency=BOB"),
  );
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Modals
  const [buyOpen, setBuyOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ResaleItem | null>(null);
  const [extraCostItem, setExtraCostItem] = useState<ResaleItem | null>(null);
  const [sellItem, setSellItem] = useState<ResaleItem | null>(null);
  const [detailItem, setDetailItem] = useState<ResaleItem | null>(null);

  // Inline delete confirm
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((current) => (current === message ? null : current));
    }, 4500);
  }, []);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [accs, resale] = await Promise.all([
        apiFetch<AccountsResponse>("/accounts"),
        apiFetch<ResaleResponse>(`/resale?status=ALL&currency=${currency}`),
      ]);
      setAccountsRes(accs);
      setResaleRes(resale);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo cargar tu inventario.",
      );
    } finally {
      setLoading(false);
    }
  }, [currency]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (dataVersion > 0) void loadData();
  }, [dataVersion, loadData]);

  // Instant 0ms local filtering for status tabs & search (no extra roundtrips!)
  const filteredItems = useMemo(() => {
    const all = resaleRes?.items ?? [];
    const q = search.trim().toLowerCase();
    return all.filter((item) => {
      if (statusFilter === "ACTIVE" && item.remainingQuantity === 0) {
        return false;
      }
      if (
        statusFilter !== "ALL" &&
        statusFilter !== "ACTIVE" &&
        item.status !== statusFilter
      ) {
        return false;
      }
      if (q) {
        const hay = [
          item.name,
          item.source,
          item.buyerName,
          item.notes,
          ...(item.sales ?? []).map((s) => s.buyerName),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [resaleRes, statusFilter, search]);

  async function handleDelete(item: ResaleItem) {
    setBusyId(item.id);
    setError(null);
    try {
      await apiFetch(`/resale/${item.id}`, { method: "DELETE" });
      if (item.imageUrl) {
        await deleteResalePhotoByUrl(item.imageUrl);
      }
      setConfirmDeleteId(null);
      showToast(
        `Equipo "${item.name}" eliminado y movimientos revertidos en tus cuentas.`,
      );
      await Promise.all([loadData(), refreshShellStats()]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo eliminar el equipo.",
      );
    } finally {
      setBusyId(null);
    }
  }

  const activeAccounts = useMemo(
    () => accountsRes?.accounts.filter((a) => !a.isArchived) ?? [],
    [accountsRes],
  );
  const hasUsdAccounts = useMemo(
    () => activeAccounts.some((a) => a.currency === "USD"),
    [activeAccounts],
  );

  const summary = resaleRes?.summary;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Compra y Venta
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Registra equipos o lotes que compras para vender, divide pagos entre
            efectivo y QR, suma costos extra y calcula tu ganancia neta real.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={filteredItems.length === 0}
            onClick={async () => {
              if (filteredItems.length === 0) return;
              try {
                const userName =
                  profile?.nickname ||
                  profile?.fullName ||
                  profile?.email?.split("@")[0] ||
                  undefined;
                await exportInventoryExcel(filteredItems, currency, userName);
                showToast(
                  "Inventario y ventas detalladas exportados a Excel real (.xlsx).",
                );
              } catch {
                setError("No se pudo generar el archivo Excel.");
              }
            }}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm font-medium text-slate-200 transition hover:border-emerald-500/50 hover:text-white disabled:opacity-40"
            title="Descargar inventario en Excel (.xlsx)"
          >
            <Download className="h-4 w-4 shrink-0 text-emerald-400" />
            Excel
          </button>

          {hasUsdAccounts && (
            <div className="inline-flex rounded-xl border border-slate-800 bg-[#121826] p-1">
              {(["BOB", "USD"] as Currency[]).map((cur) => (
                <button
                  key={cur}
                  type="button"
                  onClick={() => setCurrency(cur)}
                  className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                    currency === cur
                      ? "bg-sky-500 text-slate-950"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {cur === "BOB" ? "Bs" : "USD"}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            disabled={activeAccounts.length === 0}
            onClick={() => {
              setEditingItem(null);
              setBuyOpen(true);
            }}
            className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-45"
          >
            <Plus className="h-4 w-4 shrink-0" />
            Registrar compra
          </button>
        </div>
      </div>

      {!loading && activeAccounts.length === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          <span>
            Crea primero al menos una cuenta (BCP, Banco Unión o Efectivo) para
            registrar tus compras y ventas de equipos.
          </span>
          <Link
            href="/accounts"
            className="rounded-lg bg-amber-400 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300"
          >
            Ir a Cuentas →
          </Link>
        </div>
      )}

      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {/* 4 KPI cards: Profit Today / Week / Month + Capital in Stock */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-[#121826] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Ganancia Hoy</span>
            <TrendingUp className="h-4 w-4 text-emerald-400" />
          </div>
          <p
            className={`mt-2 text-2xl font-bold ${
              (summary?.profitToday ?? 0) >= 0
                ? "text-emerald-400"
                : "text-rose-400"
            }`}
          >
            {(summary?.profitToday ?? 0) >= 0 ? "+" : ""}
            {formatMoney(summary?.profitToday ?? 0, currency, privacyMode)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#121826] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Ganancia Esta Semana</span>
            <CalendarDays className="h-4 w-4 text-sky-400" />
          </div>
          <p
            className={`mt-2 text-2xl font-bold ${
              (summary?.profitThisWeek ?? 0) >= 0
                ? "text-white"
                : "text-rose-400"
            }`}
          >
            {(summary?.profitThisWeek ?? 0) >= 0 ? "+" : ""}
            {formatMoney(summary?.profitThisWeek ?? 0, currency, privacyMode)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#121826] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Ganancia Este Mes</span>
            <BadgeDollarSign className="h-4 w-4 text-emerald-400" />
          </div>
          <p
            className={`mt-2 text-2xl font-bold ${
              (summary?.profitThisMonth ?? 0) >= 0
                ? "text-emerald-400"
                : "text-rose-400"
            }`}
          >
            {(summary?.profitThisMonth ?? 0) >= 0 ? "+" : ""}
            {formatMoney(summary?.profitThisMonth ?? 0, currency, privacyMode)}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            ROI promedio: {summary?.averageRoiPercent ?? 0}% ·{" "}
            {summary?.totalUnitsSold ?? summary?.soldItemsCount ?? 0} unid. vendidas
          </p>
        </div>

        <div className="rounded-xl border border-amber-500/25 bg-[#121826] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-amber-300">
            <span>Capital en Stock</span>
            <Box className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-white">
            {formatMoney(summary?.capitalInStock ?? 0, currency, privacyMode)}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {summary?.activeItemsCount ?? 0}{" "}
            {summary?.activeItemsCount === 1 ? "producto" : "productos"}
            {(summary?.totalUnitsInStock ?? 0) > (summary?.activeItemsCount ?? 0)
              ? ` · ${summary?.totalUnitsInStock} unid. en stock`
              : " por vender"}
          </p>
        </div>
      </section>

      {/* Filter & Search bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => setStatusFilter(tab.value)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                statusFilter === tab.value
                  ? "bg-emerald-500 text-slate-950"
                  : "border border-slate-800 bg-[#121826] text-slate-400 hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar producto, origen o cliente..."
            className="w-full rounded-lg border border-slate-800 bg-[#121826] py-2 pr-3 pl-9 text-xs text-white outline-none focus:border-emerald-500"
          />
        </div>
      </div>

      {/* Equipment grid */}
      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-800 bg-[#121826] py-16 text-sm text-slate-400">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-400" />
          Cargando inventario...
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-700 bg-[#121826]/70 p-10 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
            <Package className="h-6 w-6" />
          </div>
          <h3 className="text-base font-semibold text-white">
            No hay productos en esta vista
          </h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-400">
            Registra tu próxima compra de mercadería o equipo (pagando desde tu
            banco o efectivo) y controla exactamente tu ganancia al venderlo.
          </p>
          {activeAccounts.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setEditingItem(null);
                setBuyOpen(true);
              }}
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
            >
              <Plus className="h-4 w-4" />
              Registrar primer producto
            </button>
          )}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredItems.map((item) => {
            const badge = STATUS_BADGE[item.status];
            const isSold = item.status === "SOLD" || item.remainingQuantity === 0;
            const isMultiUnit = item.quantity > 1;
            const hasPartialSales = item.soldQuantity > 0;
            const confirming = confirmDeleteId === item.id;
            const isBusy = busyId === item.id;

            return (
              <article
                key={item.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-slate-800 bg-[#121826] transition hover:border-slate-700"
              >
                {/* Photo banner */}
                <div className="relative h-40 w-full bg-slate-950">
                  {item.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-slate-700">
                      <Package className="h-12 w-12" />
                    </div>
                  )}

                  <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-xs ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                    {isMultiUnit && (
                      <span className="preserve-white inline-flex items-center gap-1 rounded-full border border-cyan-400/40 bg-black/75 px-2.5 py-0.5 text-[11px] font-bold text-cyan-300 backdrop-blur-xs">
                        <Layers className="h-3 w-3" />
                        {isSold
                          ? `${item.quantity}/${item.quantity} vendidas`
                          : `Stock: ${item.remainingQuantity}/${item.quantity}`}
                      </span>
                    )}
                  </div>

                  <span className="preserve-white absolute top-3 right-3 rounded-full bg-black/70 px-2.5 py-0.5 text-[11px] font-medium text-slate-200">
                    {item.daysInStock} {item.daysInStock === 1 ? "día" : "días"}
                  </span>
                </div>

                {/* Card content */}
                <div className="flex flex-1 flex-col p-4">
                  <div className="mb-3">
                    <h3 className="truncate text-base font-bold text-white">
                      {item.name}
                    </h3>
                    <p className="truncate text-xs text-slate-400">
                      {item.source || "Compra directa"}
                      {item.buyerName ? ` · ${item.buyerName}` : ""}
                    </p>
                  </div>

                  <div className="space-y-1.5 rounded-xl border border-slate-800/80 bg-slate-950/60 p-3 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-400">
                        {isMultiUnit
                          ? `Compra (${item.quantity} unid.):`
                          : "Precio compra:"}
                      </span>
                      <span className="font-medium text-slate-200">
                        {formatMoney(item.purchasePrice, item.currency, privacyMode)}
                      </span>
                    </div>
                    {isMultiUnit && (
                      <div className="flex justify-between">
                        <span className="text-slate-400">Costo por unidad:</span>
                        <span className="font-semibold text-sky-300">
                          {formatMoney(item.unitCost, item.currency, privacyMode)} c/u
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-slate-400">
                        Costos extra (pasajes/otros):
                      </span>
                      <span className="font-medium text-amber-300">
                        {formatMoney(item.extraCostsTotal, item.currency, privacyMode)}
                      </span>
                    </div>
                    <div className="flex justify-between border-t border-slate-800 pt-1.5 font-semibold">
                      <span className="text-slate-300">
                        {!isSold && hasPartialSales
                          ? `Capital aún en stock (${item.remainingQuantity}):`
                          : "Inversión total:"}
                      </span>
                      <span className="text-white">
                        {formatMoney(
                          !isSold && hasPartialSales
                            ? item.remainingCapitalInStock
                            : item.totalInvested,
                          item.currency,
                          privacyMode,
                        )}
                      </span>
                    </div>

                    {hasPartialSales &&
                      item.salePrice !== null &&
                      item.netProfit !== null && (
                        <>
                          <div className="flex justify-between pt-1">
                            <span className="text-slate-400">
                              {isMultiUnit && !isSold
                                ? `Vendido (${item.soldQuantity}/${item.quantity}):`
                                : "Vendido en:"}
                            </span>
                            <span className="font-semibold text-sky-300">
                              {formatMoney(item.salePrice, item.currency, privacyMode)}
                            </span>
                          </div>
                          <div className="flex justify-between rounded-lg bg-emerald-500/10 px-2 py-1.5 font-bold">
                            <span className="text-emerald-200">
                              {isMultiUnit && !isSold
                                ? "Ganancia acumulada:"
                                : "Ganancia neta:"}
                            </span>
                            <span
                              className={
                                item.netProfit >= 0
                                  ? "text-emerald-400"
                                  : "text-rose-400"
                              }
                            >
                              {item.netProfit >= 0 ? "+" : ""}
                              {formatMoney(item.netProfit, item.currency, privacyMode)}{" "}
                              {item.roiPercent !== null
                                ? `(${item.roiPercent}%)`
                                : ""}
                            </span>
                          </div>
                        </>
                      )}
                  </div>

                  {/* Actions */}
                  {confirming ? (
                    <div className="mt-4 flex items-center justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 p-2 text-xs">
                      <span className="text-rose-200">
                        ¿Eliminar y revertir saldos?
                      </span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded px-2 py-1 text-slate-300 hover:bg-slate-800"
                        >
                          No
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDelete(item)}
                          className="rounded bg-rose-500 px-2.5 py-1 font-semibold text-white hover:bg-rose-400 disabled:opacity-50"
                        >
                          {isBusy ? "..." : "Sí"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-4 flex items-center gap-1 pt-1">
                      {!isSold && (
                        <button
                          type="button"
                          onClick={() => setSellItem(item)}
                          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-emerald-500 px-2.5 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
                        >
                          <BadgeDollarSign className="h-3.5 w-3.5 shrink-0" />
                          {isMultiUnit && hasPartialSales
                            ? `Vender (${item.remainingQuantity})`
                            : "Vender"}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setExtraCostItem(item)}
                        className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-slate-800 px-2 py-1.5 text-xs font-medium text-amber-300 hover:bg-slate-700"
                        title="Sumar pasaje, cargador o vincular gasto"
                      >
                        <PlusCircle className="h-3.5 w-3.5 shrink-0" />
                        Costo
                      </button>

                      <button
                        type="button"
                        onClick={() => setDetailItem(item)}
                        className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-slate-800 px-2 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                      >
                        <Eye className="h-3.5 w-3.5 shrink-0" />
                        Ficha
                      </button>

                      <div className="ml-auto flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingItem(item);
                            setBuyOpen(true);
                          }}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                          title="Editar"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(item.id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                          title="Eliminar equipo"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modals */}
      <BuyItemModal
        open={buyOpen}
        itemToEdit={editingItem}
        accounts={accountsRes?.accounts ?? []}
        onClose={() => setBuyOpen(false)}
        onSaved={(msg) => {
          showToast(msg);
          loadData();
          refreshShellStats();
        }}
      />

      <ExtraCostModal
        item={extraCostItem}
        accounts={accountsRes?.accounts ?? []}
        onClose={() => setExtraCostItem(null)}
        onSaved={(msg) => {
          showToast(msg);
          loadData();
          refreshShellStats();
        }}
      />

      <SellItemModal
        item={sellItem}
        accounts={accountsRes?.accounts ?? []}
        onClose={() => setSellItem(null)}
        onSold={(msg) => {
          showToast(msg);
          loadData();
          refreshShellStats();
        }}
      />

      <ResaleDetailModal
        item={detailItem}
        privacyMode={privacyMode}
        onClose={() => setDetailItem(null)}
        onUpdated={(msg) => {
          showToast(msg);
          loadData();
          refreshShellStats();
        }}
      />
    </div>
  );
}
