"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  HandCoins,
  Loader2,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useUserProfile } from "@/components/UserProfileContext";
import { apiFetch, getCachedApi } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import type {
  AccountsResponse,
  Currency,
  DebtItem,
  DebtsResponse,
  DebtType,
} from "@/types/finance";

export default function DebtsPage() {
  const { privacyMode, refreshShellStats } = useUserProfile();
  const [currency, setCurrency] = useState<Currency>("BOB");
  const [filter, setFilter] = useState<"ALL" | "RECEIVABLE" | "PAYABLE" | "PAID">("ALL");
  const [data, setData] = useState<DebtsResponse | null>(() =>
    getCachedApi<DebtsResponse>("/debts?currency=BOB"),
  );
  const [accountsRes, setAccountsRes] = useState<AccountsResponse | null>(() =>
    getCachedApi<AccountsResponse>("/accounts"),
  );
  const [loading, setLoading] = useState(
    () => !getCachedApi<DebtsResponse>("/debts?currency=BOB"),
  );
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [personName, setPersonName] = useState("");
  const [debtType, setDebtType] = useState<DebtType>("RECEIVABLE");
  const [totalAmount, setTotalAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [affectAccount, setAffectAccount] = useState(false);
  const [createAccountId, setCreateAccountId] = useState("");

  // Pay modal
  const [payDebt, setPayDebt] = useState<DebtItem | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payAccountId, setPayAccountId] = useState("");
  const [saving, setSaving] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 4000);
  }, []);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [debts, accs] = await Promise.all([
        apiFetch<DebtsResponse>(`/debts?currency=${currency}`),
        apiFetch<AccountsResponse>("/accounts"),
      ]);
      setData(debts);
      setAccountsRes(accs);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudieron cargar las deudas.",
      );
    } finally {
      setLoading(false);
    }
  }, [currency]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    const num = Number(totalAmount);
    if (!Number.isFinite(num) || num <= 0) return;
    if (affectAccount && !createAccountId) {
      setError("Selecciona la cuenta donde se refleja el movimiento.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiFetch("/debts", {
        method: "POST",
        body: JSON.stringify({
          personName: personName.trim(),
          type: debtType,
          totalAmount: Number(num.toFixed(2)),
          currency,
          ...(dueDate ? { dueDate: new Date(`${dueDate}T23:59:59`).toISOString() } : {}),
          ...(notes.trim() ? { notes: notes.trim() } : {}),
          ...(affectAccount
            ? { affectAccount: true, accountId: createAccountId }
            : { affectAccount: false }),
        }),
      });
      setCreateOpen(false);
      setPersonName("");
      setTotalAmount("");
      setDueDate("");
      setNotes("");
      setAffectAccount(false);
      showToast(
        affectAccount
          ? debtType === "RECEIVABLE"
            ? "Préstamo registrado y descontado de tu cuenta."
            : "Préstamo registrado y sumado a tu cuenta."
          : "Registro de deuda guardado correctamente.",
      );
      await Promise.all([loadData(), refreshShellStats()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar.");
    } finally {
      setSaving(false);
    }
  }

  async function handlePay(e: FormEvent) {
    e.preventDefault();
    if (!payDebt) return;
    const num = Number(payAmount);
    if (!Number.isFinite(num) || num <= 0) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/debts/${payDebt.id}/pay`, {
        method: "POST",
        body: JSON.stringify({
          amount: Number(num.toFixed(2)),
          ...(payAccountId ? { accountId: payAccountId } : {}),
        }),
      });
      setPayDebt(null);
      setPayAmount("");
      showToast(
        payDebt.type === "RECEIVABLE"
          ? "Cobro registrado correctamente."
          : "Pago de deuda registrado correctamente.",
      );
      await Promise.all([loadData(), refreshShellStats()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo registrar el abono.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(item: DebtItem) {
    try {
      await apiFetch(`/debts/${item.id}`, { method: "DELETE" });
      showToast("Registro eliminado.");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo eliminar.");
    }
  }

  const matchingAccounts = (accountsRes?.accounts ?? []).filter(
    (a) => !a.isArchived && a.currency === currency,
  );
  const filteredItems = (data?.items ?? []).filter((d) => {
    if (filter === "PAID") return d.status === "PAID";
    if (filter === "RECEIVABLE") return d.type === "RECEIVABLE" && d.status === "OPEN";
    if (filter === "PAYABLE") return d.type === "PAYABLE" && d.status === "OPEN";
    return true;
  });

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Deudas (Me deben / Debo)
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Lleva control de préstamos, reservas de clientes o saldos por cobrar
            y actualiza tus cuentas al recibir pagos.
          </p>
        </div>

        <div className="flex items-center gap-2">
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
          <button
            type="button"
            onClick={() => {
              setAffectAccount(false);
              setCreateAccountId(matchingAccounts[0]?.id ?? "");
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
          >
            <Plus className="h-4 w-4" />
            Nuevo registro
          </button>
        </div>
      </div>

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

      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-emerald-500/25 bg-[#121826] p-5">
          <p className="text-xs font-medium text-slate-400">Me deben (Por cobrar)</p>
          <p className="mt-2 text-2xl font-bold text-emerald-400">
            +{formatMoney(data?.summary.totalReceivableOpen ?? 0, currency, privacyMode)}
          </p>
        </div>
        <div className="rounded-xl border border-rose-500/25 bg-[#121826] p-5">
          <p className="text-xs font-medium text-slate-400">Debo (Por pagar)</p>
          <p className="mt-2 text-2xl font-bold text-rose-400">
            -{formatMoney(data?.summary.totalPayableOpen ?? 0, currency, privacyMode)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#121826] p-5">
          <p className="text-xs font-medium text-slate-400">Balance neto de deudas</p>
          <p className="mt-2 text-2xl font-bold text-white">
            {formatMoney(data?.summary.netPosition ?? 0, currency, privacyMode)}
          </p>
        </div>
      </section>

      <div className="flex flex-wrap gap-1.5">
        {[
          { value: "ALL", label: "Todos" },
          { value: "RECEIVABLE", label: "Me deben" },
          { value: "PAYABLE", label: "Debo" },
          { value: "PAID", label: "Saldadas" },
        ].map((t) => (
          <button
            key={t.value}
            type="button"
            onClick={() => setFilter(t.value as typeof filter)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
              filter === t.value
                ? "bg-emerald-500 text-slate-950"
                : "border border-slate-800 bg-[#121826] text-slate-400 hover:text-white"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-sm text-slate-400">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-400" />
          Cargando deudas...
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-700 bg-[#121826]/70 p-10 text-center">
          <HandCoins className="mx-auto mb-3 h-8 w-8 text-emerald-400" />
          <p className="text-sm font-semibold text-white">
            Sin registros en esta vista
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Anota dinero que te deben (por ejemplo, un saldo de venta o préstamo)
            o pagos que debes hacer.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filteredItems.map((item) => {
            const isReceivable = item.type === "RECEIVABLE";
            const isPaid = item.status === "PAID";
            return (
              <article
                key={item.id}
                className={`rounded-2xl border bg-[#121826] p-5 ${
                  isPaid ? "border-slate-800/70 opacity-70" : "border-slate-800"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div
                      className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                        isReceivable
                          ? "bg-emerald-500/15 text-emerald-400"
                          : "bg-rose-500/15 text-rose-400"
                      }`}
                    >
                      {isReceivable ? (
                        <ArrowDownLeft className="h-5 w-5" />
                      ) : (
                        <ArrowUpRight className="h-5 w-5" />
                      )}
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-white">
                        {item.personName}
                      </h3>
                      <p className="text-xs text-slate-400">
                        {isReceivable ? "Me debe" : "Le debo"}
                        {item.dueDate
                          ? ` · Vence: ${new Date(item.dueDate).toLocaleDateString("es-BO")}`
                          : ""}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      isPaid
                        ? "bg-emerald-500/20 text-emerald-300"
                        : isReceivable
                          ? "bg-sky-500/15 text-sky-300"
                          : "bg-rose-500/15 text-rose-300"
                    }`}
                  >
                    {isPaid ? "Saldada" : `${item.progressPercent}%`}
                  </span>
                </div>

                <div className="mt-4 space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-400">Pendiente:</span>
                    <span className="font-bold text-white">
                      {formatMoney(item.remainingAmount, item.currency, privacyMode)}{" "}
                      <span className="font-normal text-slate-500">
                        / {formatMoney(item.totalAmount, item.currency, privacyMode)}
                      </span>
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-900">
                    <div
                      className={`h-full rounded-full ${
                        isReceivable ? "bg-emerald-500" : "bg-rose-500"
                      }`}
                      style={{ width: `${item.progressPercent}%` }}
                    />
                  </div>
                  {item.notes && (
                    <p className="pt-1 text-xs text-slate-400">{item.notes}</p>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-3">
                  {!isPaid ? (
                    <button
                      type="button"
                      onClick={() => {
                        setPayDebt(item);
                        setPayAmount(String(item.remainingAmount));
                        setPayAccountId(matchingAccounts[0]?.id ?? "");
                      }}
                      className="rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                    >
                      {isReceivable ? "Registrar cobro" : "Registrar pago"}
                    </button>
                  ) : (
                    <span className="text-xs font-medium text-emerald-400">
                      Completado
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => handleDelete(item)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create Debt Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-800 bg-[#121826] p-5 shadow-2xl sm:p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">Nuevo registro de deuda</h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mb-4 grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-slate-950 p-1">
              <button
                type="button"
                onClick={() => setDebtType("RECEIVABLE")}
                className={`rounded-lg py-1.5 text-xs font-semibold ${
                  debtType === "RECEIVABLE"
                    ? "bg-emerald-500 text-slate-950"
                    : "text-slate-400"
                }`}
              >
                Me deben
              </button>
              <button
                type="button"
                onClick={() => setDebtType("PAYABLE")}
                className={`rounded-lg py-1.5 text-xs font-semibold ${
                  debtType === "PAYABLE"
                    ? "bg-rose-500 text-white"
                    : "text-slate-400"
                }`}
              >
                Yo debo
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Nombre de la persona / cliente
                </label>
                <input
                  type="text"
                  required
                  value={personName}
                  onChange={(e) => setPersonName(e.target.value)}
                  placeholder="Ej. Carlos Mamani"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Monto total ({currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={totalAmount}
                    onChange={(e) => setTotalAmount(e.target.value)}
                    placeholder="250.00"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm font-bold text-white outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Fecha límite (opcional)
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Detalle (opcional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ej. Saldo pendiente por parlante JBL"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-500"
                />
              </div>

              {/* Optional link with real account balance */}
              <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
                <label className="flex cursor-pointer items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={affectAccount}
                    disabled={matchingAccounts.length === 0}
                    onChange={(e) => {
                      setAffectAccount(e.target.checked);
                      if (e.target.checked && !createAccountId) {
                        setCreateAccountId(matchingAccounts[0]?.id ?? "");
                      }
                    }}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-600 accent-emerald-500"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white">
                      {debtType === "RECEIVABLE"
                        ? "Descontar este préstamo de una de mis cuentas hoy"
                        : "Sumar este préstamo recibido a una de mis cuentas hoy"}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {debtType === "RECEIVABLE"
                        ? "Actívalo si hoy prestaste dinero desde tu banco o efectivo. Déjalo sin marcar si te deben por una venta fiada o préstamo antiguo."
                        : "Actívalo si hoy te depositaron o entregaron el préstamo. Déjalo sin marcar si es una deuda anterior o compra a crédito."}
                    </p>
                  </div>
                </label>

                {affectAccount && matchingAccounts.length > 0 && (
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-300">
                      {debtType === "RECEIVABLE"
                        ? "Cuenta desde donde prestaste"
                        : "Cuenta donde ingresó el préstamo"}
                    </label>
                    <select
                      value={createAccountId}
                      required
                      onChange={(e) => setCreateAccountId(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                    >
                      {matchingAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name} (
                          {formatMoney(acc.currentBalance, acc.currency)})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-emerald-500 px-5 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50"
                >
                  {saving ? "Guardando..." : "Guardar"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Pay / Collect Debt Modal */}
      {payDebt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#121826] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-white">
                  {payDebt.type === "RECEIVABLE"
                    ? "Registrar cobro"
                    : "Registrar pago"}
                </h2>
                <p className="text-xs text-slate-400">
                  {payDebt.personName} · Pendiente:{" "}
                  {formatMoney(payDebt.remainingAmount, payDebt.currency)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayDebt(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handlePay} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Monto ({payDebt.currency})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={payDebt.remainingAmount}
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-base font-bold text-white outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  {payDebt.type === "RECEIVABLE"
                    ? "Cuenta donde entra el dinero (opcional)"
                    : "Cuenta desde donde pagas (opcional)"}
                </label>
                <select
                  value={payAccountId}
                  onChange={(e) => setPayAccountId(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                >
                  <option value="">No modificar mis cuentas</option>
                  {matchingAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({formatMoney(acc.currentBalance, acc.currency)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayDebt(null)}
                  className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-emerald-500 px-5 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50"
                >
                  {saving ? "Procesando..." : "Confirmar"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
