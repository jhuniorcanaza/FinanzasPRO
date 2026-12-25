"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  HandCoins,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { useUserProfile } from "@/components/UserProfileContext";
import { apiFetch, getCachedApi } from "@/lib/api";
import { formatMoney, toLocalDateInput } from "@/lib/format";
import type {
  AccountsResponse,
  Currency,
  DebtItem,
  DebtsResponse,
  DebtType,
} from "@/types/finance";

export default function DebtsPage() {
  const { privacyMode, refreshShellStats, dataVersion } = useUserProfile();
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

  // Create / Edit modal
  const [createOpen, setCreateOpen] = useState(false);
  const [editingDebt, setEditingDebt] = useState<DebtItem | null>(null);
  const [personName, setPersonName] = useState("");
  const [debtType, setDebtType] = useState<DebtType>("RECEIVABLE");
  const [totalAmount, setTotalAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [affectAccount, setAffectAccount] = useState(false);
  const [createAccountId, setCreateAccountId] = useState("");

  // Inline confirmations
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmRevertId, setConfirmRevertId] = useState<string | null>(null);
  const [revertingId, setRevertingId] = useState<string | null>(null);

  // Pay modal (payAccountId: null = not chosen yet, "" = no account change, uuid = chosen account)
  const [payDebt, setPayDebt] = useState<DebtItem | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payAccountId, setPayAccountId] = useState<string | null>(null);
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

  useEffect(() => {
    if (dataVersion > 0) void loadData();
  }, [dataVersion, loadData]);

  function openCreateModal() {
    setEditingDebt(null);
    setPersonName("");
    setDebtType("RECEIVABLE");
    setTotalAmount("");
    setDueDate("");
    setNotes("");
    setAffectAccount(false);
    setCreateAccountId(matchingAccounts[0]?.id ?? "");
    setCreateOpen(true);
  }

  function openEditModal(item: DebtItem) {
    setEditingDebt(item);
    setPersonName(item.personName);
    setDebtType(item.type);
    setTotalAmount(String(item.totalAmount));
    setDueDate(toLocalDateInput(item.dueDate));
    setNotes(item.notes ?? "");
    setAffectAccount(false);
    setCreateAccountId("");
    setCreateOpen(true);
  }

  async function handleSaveDebt(e: FormEvent) {
    e.preventDefault();
    const num = Number(totalAmount);
    if (!Number.isFinite(num) || num <= 0) return;

    if (editingDebt) {
      if (num < editingDebt.paidAmount) {
        setError(
          `El monto total no puede ser menor a lo ya abonado (${formatMoney(editingDebt.paidAmount, editingDebt.currency)}).`,
        );
        return;
      }
      setSaving(true);
      setError(null);
      try {
        await apiFetch(`/debts/${editingDebt.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            personName: personName.trim(),
            ...(editingDebt.paidAmount === 0 ? { type: debtType } : {}),
            totalAmount: Number(num.toFixed(2)),
            dueDate: dueDate
              ? new Date(`${dueDate}T23:59:59`).toISOString()
              : null,
            notes: notes.trim() || null,
          }),
        });
        setCreateOpen(false);
        setEditingDebt(null);
        showToast("Deuda actualizada correctamente.");
        await Promise.all([loadData(), refreshShellStats()]);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "No se pudo actualizar la deuda.",
        );
      } finally {
        setSaving(false);
      }
      return;
    }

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
          ...(dueDate
            ? { dueDate: new Date(`${dueDate}T23:59:59`).toISOString() }
            : {}),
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
    if (payAccountId === null) {
      setError(
        payDebt.type === "RECEIVABLE"
          ? 'Selecciona la cuenta donde entró el dinero (o elige "No mover cuentas").'
          : 'Selecciona la cuenta desde donde pagas (o elige "No mover cuentas").',
      );
      return;
    }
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
      setPayAccountId(null);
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

  async function handleRevertLastPayment(item: DebtItem) {
    setRevertingId(item.id);
    setError(null);
    try {
      const res = await apiFetch<{
        revertedAmount: number;
        reversedAccountName: string | null;
      }>(`/debts/${item.id}/revert-last-payment`, { method: "POST" });
      setConfirmRevertId(null);
      showToast(
        res.reversedAccountName
          ? `Se deshizo el abono de ${formatMoney(res.revertedAmount, item.currency)} y se revirtió en "${res.reversedAccountName}".`
          : `Se deshizo el último abono de ${formatMoney(res.revertedAmount, item.currency)}.`,
      );
      await Promise.all([loadData(), refreshShellStats()]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo deshacer el último abono.",
      );
    } finally {
      setRevertingId(null);
    }
  }

  async function handleDelete(item: DebtItem) {
    try {
      await apiFetch(`/debts/${item.id}`, { method: "DELETE" });
      setConfirmDeleteId(null);
      showToast("Registro eliminado.");
      await Promise.all([loadData(), refreshShellStats()]);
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
            onClick={openCreateModal}
            className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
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
            {(data?.summary.totalReceivableOpen ?? 0) > 0 ? "+" : ""}
            {formatMoney(data?.summary.totalReceivableOpen ?? 0, currency, privacyMode)}
          </p>
        </div>
        <div className="rounded-xl border border-rose-500/25 bg-[#121826] p-5">
          <p className="text-xs font-medium text-slate-400">Debo (Por pagar)</p>
          <p className="mt-2 text-2xl font-bold text-rose-400">
            {(data?.summary.totalPayableOpen ?? 0) > 0 ? "-" : ""}
            {formatMoney(data?.summary.totalPayableOpen ?? 0, currency, privacyMode)}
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
            const isOverdue = !isPaid && Boolean(item.isOverdue);
            const daysUntilDue = item.daysUntilDue ?? null;
            const isDueSoon =
              !isPaid &&
              !isOverdue &&
              daysUntilDue !== null &&
              daysUntilDue >= 0 &&
              daysUntilDue <= 3;
            const isConfirmingDelete = confirmDeleteId === item.id;

            return (
              <article
                key={item.id}
                className={`rounded-2xl border bg-[#121826] p-5 transition ${
                  isPaid
                    ? "border-slate-800/70 opacity-70"
                    : isOverdue
                      ? "border-rose-500/50"
                      : isDueSoon
                        ? "border-amber-500/40"
                        : "border-slate-800"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        isOverdue
                          ? "bg-rose-500/20 text-rose-400"
                          : isReceivable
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
                    <div className="min-w-0">
                      <h3 className="truncate text-base font-bold text-white">
                        {item.personName}
                      </h3>
                      <p className="text-xs text-slate-400">
                        {isReceivable ? "Me debe" : "Le debo"}
                        {item.dueDate
                          ? ` · Vence: ${new Date(item.dueDate).toLocaleDateString("es-BO")}`
                          : ""}
                      </p>
                      {!isPaid && (isOverdue || isDueSoon) && (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {isOverdue ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/15 px-2 py-0.5 text-[11px] font-bold text-rose-300">
                              <AlertTriangle className="h-3 w-3 shrink-0" />
                              Vencida hace {item.overdueDays ?? 1}{" "}
                              {(item.overdueDays ?? 1) === 1 ? "día" : "días"}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                              <CalendarClock className="h-3 w-3 shrink-0" />
                              {daysUntilDue === 0
                                ? "Vence hoy"
                                : `Vence en ${daysUntilDue} ${daysUntilDue === 1 ? "día" : "días"}`}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      isPaid
                        ? "bg-emerald-500/20 text-emerald-300"
                        : isOverdue
                          ? "bg-rose-500/20 text-rose-300"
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

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {!isPaid ? (
                      <button
                        type="button"
                        onClick={() => {
                          setPayDebt(item);
                          setPayAmount(String(item.remainingAmount));
                          setPayAccountId(
                            matchingAccounts.length === 1
                              ? matchingAccounts[0].id
                              : null,
                          );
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

                    {item.paidAmount > 0 &&
                      (confirmRevertId === item.id ? (
                        <div className="flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[11px]">
                          <span className="text-amber-200">
                            ¿Deshacer último {isReceivable ? "cobro" : "pago"}?
                          </span>
                          <button
                            type="button"
                            onClick={() => setConfirmRevertId(null)}
                            className="rounded px-1.5 py-0.5 text-slate-300 hover:bg-slate-800"
                          >
                            No
                          </button>
                          <button
                            type="button"
                            disabled={revertingId === item.id}
                            onClick={() => handleRevertLastPayment(item)}
                            className="rounded bg-amber-400 px-2 py-0.5 font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
                          >
                            {revertingId === item.id ? "..." : "Sí"}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            setConfirmRevertId(item.id);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/20"
                          title="Deshacer último cobro o pago y revertir el saldo de la cuenta"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Deshacer {isReceivable ? "cobro" : "pago"}
                        </button>
                      ))}
                  </div>

                  {isConfirmingDelete ? (
                    <div className="flex flex-wrap items-center justify-end gap-1.5 text-xs">
                      {item.paidAmount > 0 && (
                        <span className="text-[11px] text-amber-300">
                          Ya tiene {formatMoney(item.paidAmount, item.currency, privacyMode)} abonados (no modifica tus cuentas).
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded border border-slate-700 px-2 py-1 text-slate-300 hover:bg-slate-800"
                      >
                        No
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(item)}
                        className="rounded bg-rose-500 px-2.5 py-1 font-semibold text-white hover:bg-rose-400"
                      >
                        Borrar
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                        title="Editar deuda"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(item.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                        title="Eliminar registro"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create / Edit Debt Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-800 bg-[#121826] p-5 shadow-2xl sm:p-6">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-white">
                  {editingDebt ? "Editar deuda" : "Nuevo registro de deuda"}
                </h2>
                {editingDebt && (
                  <p className="text-xs text-slate-400">
                    Actualiza nombre, monto total, fecha límite o detalle.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setCreateOpen(false);
                  setEditingDebt(null);
                }}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mb-4 grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-slate-950 p-1">
              <button
                type="button"
                disabled={Boolean(editingDebt && editingDebt.paidAmount > 0)}
                onClick={() => setDebtType("RECEIVABLE")}
                className={`rounded-lg py-1.5 text-xs font-semibold disabled:opacity-60 ${
                  debtType === "RECEIVABLE"
                    ? "bg-emerald-500 text-slate-950"
                    : "text-slate-400"
                }`}
              >
                Me deben
              </button>
              <button
                type="button"
                disabled={Boolean(editingDebt && editingDebt.paidAmount > 0)}
                onClick={() => setDebtType("PAYABLE")}
                className={`rounded-lg py-1.5 text-xs font-semibold disabled:opacity-60 ${
                  debtType === "PAYABLE"
                    ? "bg-rose-500 text-white"
                    : "text-slate-400"
                }`}
              >
                Yo debo
              </button>
            </div>
            {editingDebt && editingDebt.paidAmount > 0 && (
              <p className="-mt-2 mb-3 text-[11px] text-slate-400">
                El tipo queda bloqueado porque ya registraste abonos (
                {formatMoney(
                  editingDebt.paidAmount,
                  editingDebt.currency,
                  privacyMode,
                )}
                ).
              </p>
            )}

            <form onSubmit={handleSaveDebt} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Nombre de la persona / cliente
                </label>
                <input
                  type="text"
                  required
                  value={personName}
                  onChange={(e) => setPersonName(e.target.value)}
                  placeholder="Nombre de la persona o cliente"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Monto total (
                    {(editingDebt?.currency ?? currency) === "USD"
                      ? "USD"
                      : "Bs"}
                    )
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={
                      editingDebt && editingDebt.paidAmount > 0
                        ? editingDebt.paidAmount
                        : 0.01
                    }
                    required
                    value={totalAmount}
                    onChange={(e) => setTotalAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm font-bold text-white outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-300">
                      Fecha límite (opcional)
                    </label>
                    {dueDate && (
                      <button
                        type="button"
                        onClick={() => setDueDate("")}
                        className="text-[11px] font-medium text-slate-400 hover:text-rose-400"
                      >
                        Quitar
                      </button>
                    )}
                  </div>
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
                  placeholder="Motivo o referencia (opcional)"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-500"
                />
              </div>

              {/* Optional link with real account balance (create only) */}
              {!editingDebt && (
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
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setCreateOpen(false);
                    setEditingDebt(null);
                  }}
                  className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-emerald-500 px-5 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50"
                >
                  {saving
                    ? "Guardando..."
                    : editingDebt
                      ? "Guardar cambios"
                      : "Guardar"}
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
                  {formatMoney(
                    payDebt.remainingAmount,
                    payDebt.currency,
                    privacyMode,
                  )}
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
                  Monto ({payDebt.currency === "USD" ? "USD" : "Bs"})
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
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  {payDebt.type === "RECEIVABLE"
                    ? "Elige dónde entró este dinero:"
                    : "Elige desde qué cuenta pagas:"}
                </label>
                {payAccountId === null && (
                  <p className="mb-2 text-[11px] text-amber-300">
                    Toca una opción para evitar registrar el movimiento en la cuenta equivocada.
                  </p>
                )}
                <div className="grid grid-cols-2 gap-2">
                  {matchingAccounts.map((acc) => {
                    const selected = payAccountId === acc.id;
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => setPayAccountId(acc.id)}
                        className={`flex flex-col items-start rounded-xl border px-3 py-2 text-left transition ${
                          selected
                            ? "border-emerald-500 bg-emerald-500/15"
                            : "border-slate-700 bg-slate-950 hover:border-slate-500"
                        }`}
                      >
                        <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: acc.color }}
                          />
                          <span className="truncate">{acc.name}</span>
                        </span>
                        <span className="mt-0.5 text-[11px] text-slate-400">
                          {formatMoney(acc.currentBalance, acc.currency, privacyMode)}
                        </span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setPayAccountId("")}
                    className={`flex flex-col items-start rounded-xl border px-3 py-2 text-left transition ${
                      payAccountId === ""
                        ? "border-emerald-500 bg-emerald-500/15"
                        : "border-slate-700 bg-slate-950 hover:border-slate-500"
                    }`}
                  >
                    <span className="text-xs font-semibold text-white">
                      No mover cuentas
                    </span>
                    <span className="mt-0.5 text-[11px] text-slate-400">
                      Solo marcar abono
                    </span>
                  </button>
                </div>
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
