"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  ArrowLeftRight,
  ArrowRight,
  Briefcase,
  CheckCircle2,
  History,
  Landmark,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Wallet,
} from "lucide-react";
import { AccountDetailModal } from "@/components/accounts/AccountDetailModal";
import { AccountFormModal } from "@/components/accounts/AccountFormModal";
import { AccountIcon } from "@/components/accounts/AccountIcon";
import { AdjustBalanceModal } from "@/components/accounts/AdjustBalanceModal";
import { TransferModal } from "@/components/accounts/TransferModal";
import { useUserProfile } from "@/components/UserProfileContext";
import { apiFetch, getCachedApi } from "@/lib/api";
import {
  ACCOUNT_TYPE_LABELS,
  formatDateTime,
  formatMoney,
} from "@/lib/format";
import type {
  AccountItem,
  AccountsResponse,
  TransferRecord,
} from "@/types/finance";

export default function AccountsPage() {
  const { privacyMode, refreshShellStats, dataVersion } = useUserProfile();
  const [includeArchived, setIncludeArchived] = useState(false);
  const [data, setData] = useState<AccountsResponse | null>(() =>
    getCachedApi<AccountsResponse>("/accounts?includeArchived=false"),
  );
  const [transfers, setTransfers] = useState<TransferRecord[]>(
    () =>
      getCachedApi<TransferRecord[]>("/accounts/transfers/recent?limit=15") ??
      [],
  );
  const [loading, setLoading] = useState(
    () => !getCachedApi<AccountsResponse>("/accounts?includeArchived=false"),
  );
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Modals state
  const [formOpen, setFormOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<AccountItem | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferFromId, setTransferFromId] = useState<string | null>(null);
  const [adjustAccount, setAdjustAccount] = useState<AccountItem | null>(null);
  const [detailAccountId, setDetailAccountId] = useState<string | null>(null);

  // Inline confirmation states
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmRevertId, setConfirmRevertId] = useState<string | null>(null);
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
      const [accountsRes, transfersRes] = await Promise.all([
        apiFetch<AccountsResponse>(
          `/accounts?includeArchived=${includeArchived ? "true" : "false"}`,
        ),
        apiFetch<TransferRecord[]>("/accounts/transfers/recent?limit=15"),
      ]);
      setData(accountsRes);
      setTransfers(transfersRes);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudieron cargar tus cuentas.",
      );
    } finally {
      setLoading(false);
    }
  }, [includeArchived]);

  useEffect(() => {
    const cachedAccs = getCachedApi<AccountsResponse>(
      `/accounts?includeArchived=${includeArchived ? "true" : "false"}`,
    );
    if (!cachedAccs) setLoading(true);
    loadData();
  }, [loadData, includeArchived]);

  useEffect(() => {
    if (dataVersion > 0) void loadData();
  }, [dataVersion, loadData]);

  async function handleArchiveToggle(account: AccountItem) {
    setBusyId(account.id);
    setError(null);
    try {
      const action = account.isArchived ? "restore" : "archive";
      await apiFetch(`/accounts/${account.id}/${action}`, { method: "PATCH" });
      showToast(
        account.isArchived
          ? `Cuenta "${account.name}" restaurada.`
          : `Cuenta "${account.name}" archivada.`,
      );
      await Promise.all([loadData(), refreshShellStats()]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo actualizar el estado de la cuenta.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteAccount(account: AccountItem) {
    setBusyId(account.id);
    setError(null);
    try {
      await apiFetch(`/accounts/${account.id}`, { method: "DELETE" });
      setConfirmDeleteId(null);
      showToast(`Cuenta "${account.name}" eliminada.`);
      await Promise.all([loadData(), refreshShellStats()]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo eliminar la cuenta.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleRevertTransfer(transfer: TransferRecord) {
    setBusyId(transfer.id);
    setError(null);
    try {
      await apiFetch(`/accounts/transfers/${transfer.id}`, {
        method: "DELETE",
      });
      setConfirmRevertId(null);
      showToast("Traspaso revertido y saldos restaurados correctamente.");
      await Promise.all([loadData(), refreshShellStats()]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo revertir el traspaso.",
      );
    } finally {
      setBusyId(null);
    }
  }

  const activeAccounts =
    data?.accounts.filter((account) => !account.isArchived) ?? [];
  const hasUsd =
    (data?.summary.totalsByCurrency.USD ?? 0) > 0 ||
    (data?.accounts.some((a) => a.currency === "USD") ?? false);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Cuentas, Bancos y Traspasos
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Administra tus tarjetas (BCP, Banco Unión), efectivo, billeteras QR
            y mueve dinero entre ellas sin distorsionar tus gastos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setTransferFromId(null);
              setTransferOpen(true);
            }}
            disabled={activeAccounts.length < 2}
            title={
              activeAccounts.length < 2
                ? "Crea al menos 2 cuentas activas para hacer traspasos"
                : "Hacer traspaso entre cuentas"
            }
            className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:border-emerald-500/60 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <ArrowLeftRight className="h-4 w-4 shrink-0 text-emerald-400" />
            Hacer traspaso
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingAccount(null);
              setFormOpen(true);
            }}
            className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
          >
            <Plus className="h-4 w-4 shrink-0" />
            Nueva cuenta
          </button>
        </div>
      </div>

      {/* Feedback banners */}
      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => loadData()}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-rose-400/40 px-2.5 py-1 text-xs font-medium text-rose-200 hover:bg-rose-500/20"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reintentar
          </button>
        </div>
      )}

      {/* KPI Summary */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-[#121826] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Liquidez Total (Bs)</span>
            <Wallet className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-white">
            {formatMoney(data?.summary.totalsByCurrency.BOB ?? 0, "BOB", privacyMode)}
          </p>
          {hasUsd && (
            <p className="mt-1 text-xs font-medium text-sky-400">
              + {formatMoney(data?.summary.totalsByCurrency.USD ?? 0, "USD", privacyMode)}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#121826] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Dinero Personal</span>
            <Landmark className="h-4 w-4 text-sky-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-white">
            {formatMoney(
              data?.summary.personalLiquidityByCurrency.BOB ?? 0,
              "BOB",
              privacyMode,
            )}
          </p>
          {hasUsd && (
            <p className="mt-1 text-xs text-slate-400">
              +{" "}
              {formatMoney(
                data?.summary.personalLiquidityByCurrency.USD ?? 0,
                "USD",
                privacyMode,
              )}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#121826] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Capital de Negocio</span>
            <Briefcase className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-white">
            {formatMoney(
              data?.summary.businessCapitalByCurrency.BOB ?? 0,
              "BOB",
              privacyMode,
            )}
          </p>
          {hasUsd && (
            <p className="mt-1 text-xs text-slate-400">
              +{" "}
              {formatMoney(
                data?.summary.businessCapitalByCurrency.USD ?? 0,
                "USD",
                privacyMode,
              )}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#121826] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Cuentas Activas</span>
            <ArrowLeftRight className="h-4 w-4 text-violet-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-white">
            {data?.summary.activeCount ?? 0}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {transfers.length}{" "}
            {transfers.length === 1
              ? "traspaso reciente"
              : "traspasos recientes"}
          </p>
        </div>
      </section>

      {/* Accounts grid */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-white">
            Tus cuentas y billeteras
          </h2>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-400 hover:text-slate-200">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
              className="h-3.5 w-3.5 accent-emerald-500"
            />
            Mostrar archivadas
          </label>
        </div>

        {loading ? (
          <div className="flex items-center justify-center rounded-2xl border border-slate-800 bg-[#121826] py-16 text-sm text-slate-400">
            <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-400" />
            Cargando tus cuentas...
          </div>
        ) : !data || data.accounts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-700 bg-[#121826]/70 p-10 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <Landmark className="h-6 w-6" />
            </div>
            <h3 className="text-base font-semibold text-white">
              Aún no registraste ninguna cuenta
            </h3>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-400">
              Empieza agregando tus cuentas reales como{" "}
              <span className="text-slate-200">BCP</span>,{" "}
              <span className="text-slate-200">Banco Unión</span> y{" "}
              <span className="text-slate-200">Efectivo</span> para controlar
              cuánto dinero tienes disponible en cada lugar.
            </p>
            <button
              type="button"
              onClick={() => {
                setEditingAccount(null);
                setFormOpen(true);
              }}
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
            >
              <Plus className="h-4 w-4" />
              Crear mi primera cuenta
            </button>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {data.accounts.map((account) => {
              const isBusy = busyId === account.id;
              const isConfirmingDelete = confirmDeleteId === account.id;

              return (
                <article
                  key={account.id}
                  className={`relative overflow-hidden rounded-2xl border bg-[#121826] p-5 transition ${
                    account.isArchived
                      ? "border-slate-800/70 opacity-70"
                      : "border-slate-800 hover:border-slate-700"
                  }`}
                >
                  {/* Top color accent bar */}
                  <div
                    className="absolute inset-x-0 top-0 h-1"
                    style={{ backgroundColor: account.color }}
                  />

                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
                        style={{
                          backgroundColor: `${account.color}22`,
                          color: account.color,
                        }}
                      >
                        <AccountIcon icon={account.icon} className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="truncate text-base font-bold text-white">
                          {account.name}
                        </h3>
                        <p className="text-xs text-slate-400">
                          {ACCOUNT_TYPE_LABELS[account.type]}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1">
                      <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-300">
                        {account.currency === "USD" ? "USD" : "Bs"}
                      </span>
                      {account.isBusinessCapital && (
                        <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                          Capital Negocio
                        </span>
                      )}
                      {account.isArchived && (
                        <span className="rounded-md bg-slate-700 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                          Archivada
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-5">
                    <p className="text-[11px] font-medium tracking-wide text-slate-400 uppercase">
                      Saldo disponible
                    </p>
                    <p className="mt-1 text-2xl font-bold text-white">
                      {formatMoney(account.currentBalance, account.currency, privacyMode)}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {account.transactionCount}{" "}
                      {account.transactionCount === 1
                        ? "movimiento"
                        : "movimientos"}
                    </p>
                  </div>

                  {/* Card actions */}
                  {isConfirmingDelete ? (
                    <div className="mt-4 flex items-center justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs">
                      <span className="text-rose-200">¿Eliminar cuenta?</span>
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
                          onClick={() => handleDeleteAccount(account)}
                          className="rounded bg-rose-500 px-2.5 py-1 font-semibold text-white hover:bg-rose-400 disabled:opacity-50"
                        >
                          {isBusy ? "..." : "Sí, borrar"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-5 flex flex-wrap items-center gap-1.5 border-t border-slate-800/80 pt-3.5">
                      {!account.isArchived && activeAccounts.length >= 2 && (
                        <button
                          type="button"
                          onClick={() => {
                            setTransferFromId(account.id);
                            setTransferOpen(true);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20"
                        >
                          <ArrowLeftRight className="h-3.5 w-3.5" />
                          Traspasar
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setDetailAccountId(account.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-800/80 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-700 hover:text-white"
                      >
                        <History className="h-3.5 w-3.5" />
                        Historial
                      </button>

                      {!account.isArchived && (
                        <button
                          type="button"
                          onClick={() => setAdjustAccount(account)}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-800/80 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-700 hover:text-white"
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5" />
                          Ajustar
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setEditingAccount(account);
                          setFormOpen(true);
                        }}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                        title="Editar cuenta"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleArchiveToggle(account)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-amber-300 disabled:opacity-50"
                        title={
                          account.isArchived
                            ? "Restaurar cuenta"
                            : "Archivar cuenta"
                        }
                      >
                        {account.isArchived ? (
                          <ArchiveRestore className="h-3.5 w-3.5" />
                        ) : (
                          <Archive className="h-3.5 w-3.5" />
                        )}
                      </button>

                      {account.transactionCount === 0 && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(account.id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400 disabled:opacity-50"
                          title="Eliminar cuenta (sin movimientos)"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Recent Transfers Section */}
      <section className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-white">
              Traspasos internos recientes
            </h2>
            <p className="text-xs text-slate-400">
              Movimientos entre tus cuentas (no se cuentan como gastos ni
              ingresos).
            </p>
          </div>
        </div>

        {transfers.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-800 py-8 text-center text-sm text-slate-400">
            Todavía no hiciste ningún traspaso entre cuentas.
          </p>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {transfers.map((tr) => {
              const isCross = tr.currency !== tr.destinationCurrency;
              const isConfirming = confirmRevertId === tr.id;
              const isBusy = busyId === tr.id;

              return (
                <div
                  key={tr.id}
                  className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-white">
                      <span
                        className="inline-flex items-center gap-1.5"
                        style={{ color: tr.fromAccount.color }}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: tr.fromAccount.color }}
                        />
                        {tr.fromAccount.name}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-500" />
                      <span
                        className="inline-flex items-center gap-1.5"
                        style={{ color: tr.toAccount?.color || "#10b981" }}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{
                            backgroundColor: tr.toAccount?.color || "#10b981",
                          }}
                        />
                        {tr.toAccount?.name ?? "Cuenta destino"}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">
                      {tr.description} · {formatDateTime(tr.date)}
                      {tr.notes ? ` · ${tr.notes}` : ""}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:justify-end">
                    <div className="text-right">
                      <p className="text-sm font-bold text-white">
                        {formatMoney(tr.amount, tr.currency, privacyMode)}
                      </p>
                      {isCross && (
                        <p className="text-[11px] text-emerald-400">
                          →{" "}
                          {formatMoney(
                            tr.destinationAmount,
                            tr.destinationCurrency,
                            privacyMode,
                          )}
                        </p>
                      )}
                    </div>

                    {isConfirming ? (
                      <div className="flex items-center gap-1.5 text-xs">
                        <button
                          type="button"
                          onClick={() => setConfirmRevertId(null)}
                          className="rounded border border-slate-700 px-2 py-1 text-slate-300 hover:bg-slate-800"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleRevertTransfer(tr)}
                          className="rounded bg-rose-500 px-2.5 py-1 font-semibold text-white hover:bg-rose-400 disabled:opacity-50"
                        >
                          {isBusy ? "..." : "Confirmar"}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRevertId(tr.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-800 px-2.5 py-1.5 text-xs text-slate-400 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300"
                        title="Revertir este traspaso y devolver los saldos"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Revertir
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Modals */}
      <AccountFormModal
        open={formOpen}
        accountToEdit={editingAccount}
        onClose={() => setFormOpen(false)}
        onSaved={(msg) => {
          showToast(msg);
          loadData();
          refreshShellStats();
        }}
      />

      <TransferModal
        open={transferOpen}
        accounts={data?.accounts ?? []}
        preselectedFromId={transferFromId}
        onClose={() => setTransferOpen(false)}
        onSuccess={(msg) => {
          showToast(msg);
          loadData();
          refreshShellStats();
        }}
      />

      <AdjustBalanceModal
        account={adjustAccount}
        onClose={() => setAdjustAccount(null)}
        onAdjusted={(msg) => {
          showToast(msg);
          loadData();
          refreshShellStats();
        }}
      />

      <AccountDetailModal
        accountId={detailAccountId}
        privacyMode={privacyMode}
        onClose={() => setDetailAccountId(null)}
      />
    </div>
  );
}
