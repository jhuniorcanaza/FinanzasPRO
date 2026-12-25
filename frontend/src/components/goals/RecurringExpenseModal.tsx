"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  Flame,
  Globe,
  KeyRound,
  Lock,
  Plus,
  Repeat,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import type {
  AccountItem,
  Currency,
  RecurringExpenseItem,
  ServiceDetailItem,
} from "@/types/finance";

interface RecurringExpenseModalProps {
  open: boolean;
  expenseToEdit?: RecurringExpenseItem | null;
  accounts?: AccountItem[];
  defaultCurrency?: Currency;
  onClose: () => void;
  onSaved: (message: string) => void;
}

interface DetailDraft {
  id: string;
  label: string;
  value: string;
  secret: boolean;
}

interface ServicePreset {
  chipLabel: string;
  name: string;
  billingType: "FIXED" | "VARIABLE";
  isAutoDebit?: boolean;
  paymentUrl?: string;
  dayOfMonth?: number;
  fields?: Array<{ label: string; secret?: boolean }>;
}

const SERVICE_PRESETS: ServicePreset[] = [
  {
    chipLabel: "Internet ENTEL",
    name: "Internet ENTEL",
    billingType: "FIXED",
    paymentUrl: "https://tienda.nube.entel.bo/facturas",
    dayOfMonth: 5,
    fields: [{ label: "Número de cuenta" }, { label: "Número de Instancia" }],
  },
  {
    chipLabel: "Luz ELFEC",
    name: "Luz ELFEC",
    billingType: "VARIABLE",
    paymentUrl: "https://ecommerce.elfec.com/payonline",
    dayOfMonth: 20,
    fields: [{ label: "NUS" }],
  },
  {
    chipLabel: "Gas YPFB",
    name: "Gas domiciliario YPFB",
    billingType: "VARIABLE",
    paymentUrl: "https://redesdegasenlinea.ypfb.gob.bo/",
    dayOfMonth: 5,
    fields: [
      { label: "ID. Usuario" },
      { label: "Contraseña", secret: true },
    ],
  },
  {
    chipLabel: "Google One (Auto)",
    name: "Suscripción Google One",
    billingType: "FIXED",
    isAutoDebit: true,
    dayOfMonth: 2,
    fields: [],
  },
  {
    chipLabel: "Agua Potable",
    name: "Agua Potable",
    billingType: "VARIABLE",
    dayOfMonth: 10,
    fields: [{ label: "Código / Medidor" }],
  },
  {
    chipLabel: "Plan Celular / Alquiler",
    name: "Plan Celular",
    billingType: "FIXED",
    dayOfMonth: 5,
    fields: [{ label: "Número / Contrato" }],
  },
];

const QUICK_FIELD_SUGGESTIONS: Array<{ label: string; secret?: boolean }> = [
  { label: "NUS" },
  { label: "Número de cuenta" },
  { label: "Número de Instancia" },
  { label: "ID. Usuario" },
  { label: "Contraseña", secret: true },
];

function makeDraft(
  label = "",
  value = "",
  secret = false,
): DetailDraft {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    label,
    value,
    secret,
  };
}

function toYmd(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function RecurringExpenseModal({
  open,
  expenseToEdit = null,
  accounts = [],
  defaultCurrency = "BOB",
  onClose,
  onSaved,
}: RecurringExpenseModalProps) {
  const isEditing = Boolean(expenseToEdit);

  const [name, setName] = useState("");
  const [billingType, setBillingType] = useState<"FIXED" | "VARIABLE">("FIXED");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState<Currency>(defaultCurrency);
  const [dayOfMonth, setDayOfMonth] = useState("5");
  const [nextDueYmd, setNextDueYmd] = useState("");
  const [paymentUrl, setPaymentUrl] = useState("");
  const [isAutoDebit, setIsAutoDebit] = useState(false);
  const [accountId, setAccountId] = useState("");
  const [details, setDetails] = useState<DetailDraft[]>([]);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const matchingAccounts = useMemo(
    () => accounts.filter((a) => !a.isArchived && a.currency === currency),
    [accounts, currency],
  );

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (expenseToEdit) {
      setName(expenseToEdit.name);
      setBillingType(expenseToEdit.billingType || "FIXED");
      setAmount(String(expenseToEdit.amount));
      setCurrency(expenseToEdit.currency);
      setDayOfMonth(String(expenseToEdit.dayOfMonth));
      setNextDueYmd(toYmd(expenseToEdit.nextDueDate));
      setPaymentUrl(expenseToEdit.paymentUrl ?? "");
      setIsAutoDebit(Boolean(expenseToEdit.isAutoDebit));
      setAccountId(expenseToEdit.accountId ?? "");
      setDetails(
        (expenseToEdit.serviceDetails ?? []).map((d) =>
          makeDraft(d.label, d.value, Boolean(d.secret)),
        ),
      );
      setNotes(expenseToEdit.notes ?? "");
    } else {
      setName("");
      setBillingType("FIXED");
      setAmount("");
      setCurrency(defaultCurrency);
      setDayOfMonth("5");
      setNextDueYmd("");
      setPaymentUrl("");
      setIsAutoDebit(false);
      setAccountId("");
      setDetails([]);
      setNotes("");
    }
  }, [open, expenseToEdit, defaultCurrency]);

  if (!open) return null;

  function applyPreset(preset: ServicePreset) {
    setName(preset.name);
    setBillingType(preset.billingType);
    setIsAutoDebit(Boolean(preset.isAutoDebit));
    setPaymentUrl(preset.paymentUrl ?? "");
    if (preset.dayOfMonth) setDayOfMonth(String(preset.dayOfMonth));
    setDetails(
      (preset.fields ?? []).map((f) => makeDraft(f.label, "", Boolean(f.secret))),
    );
  }

  function addDetailField(label = "", secret = false) {
    if (details.length >= 8) return;
    setDetails((prev) => [...prev, makeDraft(label, "", secret)]);
  }

  function updateDetail(
    id: string,
    field: "label" | "value" | "secret",
    val: string | boolean,
  ) {
    setDetails((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [field]: val } : row)),
    );
  }

  function removeDetail(id: string) {
    setDetails((prev) => prev.filter((row) => row.id !== id));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const numAmount = Number(amount);
    const numDay = Number(dayOfMonth);
    if (name.trim().length < 2) {
      setError("Escribe el nombre del servicio o pago.");
      return;
    }
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setError("Ingresa un monto válido.");
      return;
    }
    if (!Number.isInteger(numDay) || numDay < 1 || numDay > 31) {
      setError("El día habitual de pago debe estar entre 1 y 31.");
      return;
    }

    const cleanedDetails: ServiceDetailItem[] = details
      .map((d) => ({
        label: d.label.trim(),
        value: d.value.trim(),
        ...(d.secret ? { secret: true } : {}),
      }))
      .filter((d) => d.label.length > 0 && d.value.length > 0);

    const nextDueIso = nextDueYmd
      ? new Date(`${nextDueYmd}T12:00:00`).toISOString()
      : undefined;

    setSubmitting(true);
    try {
      if (isEditing && expenseToEdit) {
        await apiFetch(`/goals/recurring/${expenseToEdit.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            name: name.trim(),
            billingType,
            amount: Number(numAmount.toFixed(2)),
            dayOfMonth: numDay,
            ...(nextDueIso ? { nextDueDate: nextDueIso } : {}),
            paymentUrl: paymentUrl.trim() ? paymentUrl.trim() : null,
            isAutoDebit,
            serviceDetails: cleanedDetails,
            accountId: accountId || null,
            notes: notes.trim() || undefined,
          }),
        });
        onSaved(`Servicio "${name.trim()}" actualizado.`);
      } else {
        await apiFetch("/goals/recurring", {
          method: "POST",
          body: JSON.stringify({
            name: name.trim(),
            billingType,
            amount: Number(numAmount.toFixed(2)),
            currency,
            dayOfMonth: numDay,
            ...(nextDueIso ? { nextDueDate: nextDueIso } : {}),
            ...(paymentUrl.trim() ? { paymentUrl: paymentUrl.trim() } : {}),
            isAutoDebit,
            serviceDetails: cleanedDetails,
            ...(accountId ? { accountId } : {}),
            ...(notes.trim() ? { notes: notes.trim() } : {}),
          }),
        });
        onSaved(
          `Servicio "${name.trim()}" registrado. Finly te avisará 3 días antes del vencimiento y lo reservará en tu límite diario.`,
        );
      }
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo guardar el servicio.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-2 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="max-h-[92dvh] w-full max-w-lg overflow-x-hidden overflow-y-auto rounded-2xl border border-slate-800 bg-[#121826] p-4 shadow-2xl sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-white">
              {isEditing
                ? "Editar servicio / pago"
                : "Nuevo servicio o pago mensual"}
            </h2>
            <p className="text-xs text-slate-400">
              Guarda tu portal de pago en línea, códigos (NUS, cuenta,
              instancia, ID) o marca si es cobro automático.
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

        {!isEditing && (
          <div className="mb-4">
            <p className="mb-1.5 text-[11px] font-medium text-slate-400">
              Plantillas rápidas (precargan enlace y campos):
            </p>
            <div className="flex flex-wrap gap-1.5">
              {SERVICE_PRESETS.map((preset) => (
                <button
                  key={preset.chipLabel}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition hover:border-emerald-500/60 hover:text-white"
                >
                  {preset.chipLabel}
                </button>
              ))}
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Fixed vs Variable Toggle */}
          <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-slate-950 p-1">
            <button
              type="button"
              onClick={() => setBillingType("FIXED")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                billingType === "FIXED"
                  ? "bg-emerald-500 text-slate-950"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Repeat className="h-3.5 w-3.5" />
              Tarifa fija
            </button>
            <button
              type="button"
              onClick={() => setBillingType("VARIABLE")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                billingType === "VARIABLE"
                  ? "bg-amber-400 text-slate-950"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Flame className="h-3.5 w-3.5" />
              Variable (consumo)
            </button>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Nombre del servicio
            </label>
            <input
              type="text"
              required
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nombre del servicio o suscripción"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="col-span-2 sm:col-span-1">
              <label className="mb-1 block text-xs font-medium text-slate-300">
                {billingType === "VARIABLE" ? "Estimado / mes" : "Monto mensual"}
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-bold text-white outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Moneda
              </label>
              <select
                value={currency}
                disabled={isEditing}
                onChange={(e) => setCurrency(e.target.value as Currency)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm text-white outline-none focus:border-emerald-500 disabled:opacity-50"
              >
                <option value="BOB">Bs</option>
                <option value="USD">USD</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Día habitual
              </label>
              <input
                type="number"
                min="1"
                max="31"
                required
                value={dayOfMonth}
                onChange={(e) => setDayOfMonth(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {/* Auto-debit toggle & optional default account */}
          <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={isAutoDebit}
                onChange={(e) => setIsAutoDebit(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-500"
              />
              <div className="min-w-0">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                  <Zap className="h-3.5 w-3.5 text-violet-400" />
                  Cobro o débito automático en cuenta / tarjeta
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Indica que este servicio se cobra solo en tu tarjeta o cuenta,
                  sin necesidad de entrar a una web externa.
                </p>
              </div>
            </label>

            {matchingAccounts.length > 0 && (
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-400">
                  {isAutoDebit
                    ? "Cuenta / tarjeta donde se debita automáticamente (opcional)"
                    : "Cuenta habitual con la que pagas este servicio (opcional)"}
                </label>
                <select
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white outline-none focus:border-emerald-500"
                >
                  <option value="">Elegir al momento de pagar</option>
                  {matchingAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Online Payment Portal URL (shown when not auto-debit or if already has URL) */}
          {(!isAutoDebit || paymentUrl) && (
            <div>
              <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-300">
                <Globe className="h-3.5 w-3.5 text-sky-400" />
                Enlace para pagar en línea (opcional)
              </label>
              <input
                type="url"
                maxLength={300}
                value={paymentUrl}
                onChange={(e) => setPaymentUrl(e.target.value)}
                placeholder="https://portal-de-pagos.ejemplo.com"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
              />
            </div>
          )}

          {/* Dynamic Service Details (NUS, N° Cuenta, Instancia, ID Usuario, Contraseña) */}
          {!isAutoDebit && (
            <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                  <KeyRound className="h-3.5 w-3.5 text-emerald-400" />
                  Datos para pagar (NUS, Cuenta, Instancia, ID)
                </p>
                {details.length < 8 && (
                  <button
                    type="button"
                    onClick={() => addDetailField("", false)}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20"
                  >
                    <Plus className="h-3 w-3" />
                    Agregar dato
                  </button>
                )}
              </div>

              {details.length === 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_FIELD_SUGGESTIONS.map((s) => (
                    <button
                      key={s.label}
                      type="button"
                      onClick={() => addDetailField(s.label, Boolean(s.secret))}
                      className="rounded-md border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] text-slate-300 hover:border-emerald-500/50 hover:text-white"
                    >
                      + {s.label}
                    </button>
                  ))}
                </div>
              )}

              {details.map((row) => (
                <div
                  key={row.id}
                  className="flex flex-col gap-1.5 rounded-lg border border-slate-800/80 bg-slate-900/50 p-2 sm:flex-row sm:items-center"
                >
                  <input
                    type="text"
                    maxLength={50}
                    value={row.label}
                    onChange={(e) =>
                      updateDetail(row.id, "label", e.target.value)
                    }
                    placeholder="Etiqueta del dato (ej. N° Cuenta, Código)"
                    className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500"
                  />
                  <div className="flex min-w-0 flex-1 items-center gap-1.5">
                    <input
                      type="text"
                      maxLength={120}
                      value={row.value}
                      onChange={(e) =>
                        updateDetail(row.id, "value", e.target.value)
                      }
                      placeholder="Valor o código del servicio"
                      className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-white outline-none focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateDetail(row.id, "secret", !row.secret)
                      }
                      title={
                        row.secret
                          ? "Dato sensible (se oculta con ••••)"
                          : "Marcar como contraseña/PIN ocultable"
                      }
                      className={`shrink-0 rounded-lg border p-1.5 transition ${
                        row.secret
                          ? "border-amber-500/50 bg-amber-500/15 text-amber-300"
                          : "border-slate-700 bg-slate-950 text-slate-400 hover:text-white"
                      }`}
                    >
                      <Lock className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeDetail(row.id)}
                      className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                      title="Quitar dato"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Próximo vencimiento (opcional)
              </label>
              <input
                type="date"
                value={nextDueYmd}
                onChange={(e) => setNextDueYmd(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
              />
              <p className="mt-0.5 text-[10px] text-slate-500">
                Si ya debes 1 mes anterior, pon la fecha del mes atrasado.
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Nota adicional (opcional)
              </label>
              <input
                type="text"
                maxLength={200}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Observaciones o referencia (opcional)"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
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
              className="rounded-lg bg-emerald-500 px-5 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {submitting
                ? "Guardando..."
                : isEditing
                  ? "Guardar cambios"
                  : "Guardar servicio"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
