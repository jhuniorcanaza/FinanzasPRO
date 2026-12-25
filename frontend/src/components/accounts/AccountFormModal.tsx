"use client";

import { FormEvent, useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { ACCOUNT_TYPE_LABELS, BOLIVIA_ACCOUNT_PRESETS } from "@/lib/format";
import type { AccountItem, AccountType, Currency } from "@/types/finance";
import { AccountIcon } from "./AccountIcon";

interface AccountFormModalProps {
  open: boolean;
  accountToEdit: AccountItem | null;
  defaultCurrency?: Currency;
  onClose: () => void;
  onSaved: (message: string) => void;
}

const PRESETS = BOLIVIA_ACCOUNT_PRESETS;

const COLORS = [
  "#10b981",
  "#0284c7",
  "#f97316",
  "#8b5cf6",
  "#ec4899",
  "#f59e0b",
  "#ef4444",
  "#6366f1",
];

const ICONS = [
  "landmark",
  "banknote",
  "smartphone",
  "credit-card",
  "piggy-bank",
  "wallet",
];

export function AccountFormModal({
  open,
  accountToEdit,
  defaultCurrency = "BOB",
  onClose,
  onSaved,
}: AccountFormModalProps) {
  const isEditing = Boolean(accountToEdit);

  const [name, setName] = useState("");
  const [type, setType] = useState<AccountType>("BANK");
  const [currency, setCurrency] = useState<Currency>(defaultCurrency);
  const [initialBalance, setInitialBalance] = useState("0");
  const [isBusinessCapital, setIsBusinessCapital] = useState(false);
  const [color, setColor] = useState("#0284c7");
  const [icon, setIcon] = useState("landmark");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (accountToEdit) {
      setName(accountToEdit.name);
      setType(accountToEdit.type);
      setCurrency(accountToEdit.currency);
      setInitialBalance(String(accountToEdit.currentBalance));
      setIsBusinessCapital(accountToEdit.isBusinessCapital);
      setColor(accountToEdit.color);
      setIcon(accountToEdit.icon);
    } else {
      setName("");
      setType("BANK");
      setCurrency(defaultCurrency);
      setInitialBalance("0");
      setIsBusinessCapital(false);
      setColor("#0284c7");
      setIcon("landmark");
    }
  }, [open, accountToEdit, defaultCurrency]);

  if (!open) return null;

  function applyPreset(preset: (typeof PRESETS)[number]) {
    setName(preset.name);
    setType(preset.type);
    setColor(preset.color);
    setIcon(preset.icon);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setError("Escribe un nombre de al menos 2 caracteres.");
      return;
    }

    const numericBalance = Number(initialBalance);
    if (!isEditing && (!Number.isFinite(numericBalance) || numericBalance < 0)) {
      setError("Ingresa un saldo inicial válido (0 o mayor).");
      return;
    }

    setSubmitting(true);
    try {
      if (isEditing && accountToEdit) {
        await apiFetch(`/accounts/${accountToEdit.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            name: trimmed,
            type,
            isBusinessCapital,
            color,
            icon,
          }),
        });
        onSaved(`Cuenta "${trimmed}" actualizada.`);
      } else {
        await apiFetch("/accounts", {
          method: "POST",
          body: JSON.stringify({
            name: trimmed,
            type,
            currency,
            initialBalance: Number(numericBalance.toFixed(2)),
            isBusinessCapital,
            color,
            icon,
          }),
        });
        onSaved(`Cuenta "${trimmed}" creada correctamente.`);
      }
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo guardar la cuenta.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-800 bg-[#121826] p-6 shadow-2xl">
        <div className="mb-5 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-white">
              {isEditing ? "Editar cuenta" : "Nueva cuenta o billetera"}
            </h2>
            <p className="text-xs text-slate-400">
              {isEditing
                ? "Modifica los datos visuales o clasificación de tu cuenta."
                : "Registra tus bancos, efectivo o billeteras QR."}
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

        {!isEditing && (
          <div className="mb-5">
            <p className="mb-2 text-xs font-medium text-slate-400">
              Plantillas rápidas (1 clic):
            </p>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((preset) => {
                const isSelected =
                  name.trim().toLowerCase() === preset.name.toLowerCase();
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                      isSelected
                        ? "border-emerald-500 bg-emerald-500/15 text-emerald-300"
                        : "border-slate-700 bg-slate-950 text-slate-200 hover:border-emerald-500/60 hover:bg-slate-900 hover:text-white"
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: preset.color }}
                    />
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Nombre de la cuenta
            </label>
            <input
              type="text"
              required
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nombre del banco, efectivo o billetera"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Tipo de cuenta
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as AccountType)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
              >
                {(Object.keys(ACCOUNT_TYPE_LABELS) as AccountType[]).map(
                  (key) => (
                    <option key={key} value={key}>
                      {ACCOUNT_TYPE_LABELS[key]}
                    </option>
                  ),
                )}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Moneda
              </label>
              <select
                value={currency}
                disabled={isEditing}
                onChange={(e) => setCurrency(e.target.value as Currency)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-emerald-500 disabled:opacity-50"
              >
                <option value="BOB">Bolivianos (Bs)</option>
                <option value="USD">Dólares (USD)</option>
              </select>
            </div>
          </div>

          {!isEditing ? (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Saldo inicial actual ({currency === "BOB" ? "Bs" : "USD"})
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={initialBalance}
                onChange={(e) => setInitialBalance(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Cuánto dinero tienes hoy mismo en esta cuenta o billetera.
              </p>
            </div>
          ) : (
            <p className="rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2 text-xs text-slate-400">
              Para modificar el saldo real usa el botón{" "}
              <span className="font-medium text-slate-200">Ajustar</span> en la
              tarjeta de esta cuenta, así el historial siempre cuadra al
              centavo.
            </p>
          )}

          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
            <input
              type="checkbox"
              checked={isBusinessCapital}
              onChange={(e) => setIsBusinessCapital(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-emerald-500"
            />
            <div>
              <span className="block text-sm font-medium text-white">
                Marcar como Capital de Negocio
              </span>
              <span className="block text-xs text-slate-400">
                Separa en tu resumen el dinero destinado a tu inventario o
                negocio de tu dinero personal.
              </span>
            </div>
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Color
              </label>
              <div className="grid max-w-[168px] grid-cols-4 gap-2.5">
                {COLORS.map((hex) => {
                  const selected = color === hex;
                  return (
                    <button
                      key={hex}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setColor(hex)}
                      className={`preserve-white flex h-8 w-8 items-center justify-center rounded-full transition ${
                        selected
                          ? "scale-105"
                          : "opacity-80 hover:scale-105 hover:opacity-100"
                      }`}
                      style={{
                        backgroundColor: hex,
                        ...(selected
                          ? {
                              boxShadow:
                                "0 0 0 2px var(--bg-card), 0 0 0 4px var(--text-main)",
                            }
                          : {}),
                      }}
                      aria-label={`Color ${hex}`}
                    >
                      {selected && (
                        <Check className="h-4 w-4 stroke-[3] text-white drop-shadow-xs" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Ícono
              </label>
              <div className="grid max-w-[156px] grid-cols-3 gap-2">
                {ICONS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setIcon(item)}
                    className={`flex h-9 w-9 items-center justify-center rounded-lg border transition ${
                      icon === item
                        ? "border-emerald-500 bg-emerald-500/15 text-emerald-400 ring-2 ring-emerald-500/35"
                        : "border-slate-700 bg-slate-950 text-slate-400 hover:text-white"
                    }`}
                    aria-label={`Ícono ${item}`}
                  >
                    <AccountIcon icon={item} className="h-4 w-4" />
                  </button>
                ))}
              </div>
            </div>
          </div>

          {error && (
            <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-emerald-500 px-5 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
            >
              {submitting
                ? "Guardando..."
                : isEditing
                  ? "Guardar cambios"
                  : "Crear cuenta"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
