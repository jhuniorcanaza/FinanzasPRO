"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Check,
  Clock,
  Landmark,
  Package,
  Plus,
  Trash2,
} from "lucide-react";
import { FinlyLogo } from "@/components/brand/FinlyLogo";
import { useUserProfile } from "@/components/UserProfileContext";
import { apiFetch, getBrowserTimeZone } from "@/lib/api";
import { BOLIVIA_ACCOUNT_PRESETS } from "@/lib/format";
import type { AccountType, Currency } from "@/types/finance";

interface DraftAccount {
  id: string;
  name: string;
  type: AccountType;
  color: string;
  icon: string;
  balance: string;
}

export default function OnboardingPage() {
  const router = useRouter();
  const { refreshProfile } = useUserProfile();
  const detectedTz = getBrowserTimeZone();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [currency, setCurrency] = useState<Currency>("BOB");
  const [accounts, setAccounts] = useState<DraftAccount[]>([
    {
      id: "primary",
      name: "Efectivo",
      type: "CASH",
      color: "#10b981",
      icon: "banknote",
      balance: "",
    },
  ]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [enableInventory, setEnableInventory] = useState(true);
  const [enableDailyReminder, setEnableDailyReminder] = useState(true);
  const [reminderHour, setReminderHour] = useState("20:00");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const currentAccount = accounts[activeIndex] ?? accounts[0];

  function updateAccount(index: number, patch: Partial<DraftAccount>) {
    setAccounts((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item)),
    );
  }

  function addAnotherAccount() {
    const nextPreset =
      BOLIVIA_ACCOUNT_PRESETS.find(
        (p) =>
          !accounts.some(
            (a) => a.name.toLowerCase() === p.name.toLowerCase(),
          ),
      ) ?? BOLIVIA_ACCOUNT_PRESETS[1];

    setAccounts((prev) => [
      ...prev,
      {
        id: `${Date.now()}`,
        name: nextPreset.name,
        type: nextPreset.type,
        color: nextPreset.color,
        icon: nextPreset.icon,
        balance: "",
      },
    ]);
    setActiveIndex(accounts.length);
  }

  function removeAccount(index: number) {
    if (accounts.length <= 1) return;
    setAccounts((prev) => prev.filter((_, idx) => idx !== index));
    setActiveIndex(Math.max(0, index - 1));
  }

  async function handleFinish() {
    setError(null);
    setSaving(true);
    try {
      // 1. Save currency, timezone and module preference
      await apiFetch("/auth/preferences", {
        method: "PATCH",
        body: JSON.stringify({
          defaultCurrency: currency,
          timezone: detectedTz,
          resaleModuleEnabled: enableInventory,
        }),
      });

      // 2. Create initial accounts
      for (const acc of accounts) {
        const cleanName = acc.name.trim();
        if (!cleanName) continue;
        const parsed = Number(acc.balance);
        const safeBalance =
          Number.isFinite(parsed) && parsed >= 0 ? Number(parsed.toFixed(2)) : 0;

        await apiFetch("/accounts", {
          method: "POST",
          body: JSON.stringify({
            name: cleanName,
            type: acc.type,
            currency,
            initialBalance: safeBalance,
            color: acc.color,
            icon: acc.icon,
          }),
        }).catch(() => {
          // Ignora si el usuario ya tenía una cuenta con el mismo nombre
        });
      }

      // 3. Optional daily reminder at 20:00 local device time
      if (enableDailyReminder) {
        const [hh, mm] = reminderHour.split(":").map(Number);
        const remindDate = new Date();
        remindDate.setHours(hh || 20, mm || 0, 0, 0);
        if (remindDate <= new Date()) {
          remindDate.setDate(remindDate.getDate() + 1);
        }
        await apiFetch("/reminders", {
          method: "POST",
          body: JSON.stringify({
            title: "Anotar mis gastos del día",
            notes: "Toma 30 segundos registrar pasajes, comida y ventas de hoy.",
            remindAt: remindDate.toISOString(),
            repeat: "DAILY",
            isEnabled: true,
          }),
        }).catch(() => {});
      }

      await refreshProfile();
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo guardar tu configuración inicial.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-[82vh] max-w-2xl flex-col justify-center py-6">
      <div className="rounded-3xl border border-slate-800 bg-[#121826] p-6 shadow-2xl sm:p-8">
        {/* Progress header */}
        <div className="mb-8 flex items-center justify-between">
          <div className="flex items-center gap-2">
            {[1, 2, 3].map((s) => (
              <div
                key={s}
                className={`h-2 rounded-full transition-all ${
                  step >= s ? "w-10 bg-emerald-500" : "w-6 bg-slate-800"
                }`}
              />
            ))}
          </div>
          <span className="text-xs font-medium text-slate-400">
            Paso {step} de 3
          </span>
        </div>

        {/* STEP 1: Currency & Timezone */}
        {step === 1 && (
          <div className="space-y-6 text-center">
            <div className="mx-auto flex justify-center">
              <FinlyLogo size="xl" showText={false} />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-white">
                ¡Bienvenido a Finly!
              </h1>
              <p className="mt-1 text-sm text-slate-400">
                Elige tu moneda principal para configurar tu panel en 20
                segundos.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setCurrency("BOB")}
                className={`rounded-2xl border p-5 text-left transition ${
                  currency === "BOB"
                    ? "border-emerald-500 bg-emerald-500/10"
                    : "border-slate-800 bg-slate-950/60 hover:border-slate-600"
                }`}
              >
                <p className="text-lg font-bold text-white">Bolivianos (Bs)</p>
                <p className="mt-1 text-xs text-slate-400">
                  Código BOB · Recomendado para Bolivia
                </p>
              </button>

              <button
                type="button"
                onClick={() => setCurrency("USD")}
                className={`rounded-2xl border p-5 text-left transition ${
                  currency === "USD"
                    ? "border-emerald-500 bg-emerald-500/10"
                    : "border-slate-800 bg-slate-950/60 hover:border-slate-600"
                }`}
              >
                <p className="text-lg font-bold text-white">Dólares ($ USD)</p>
                <p className="mt-1 text-xs text-slate-400">
                  Código USD · También puedes combinar con Bs luego
                </p>
              </button>
            </div>

            <div className="inline-flex items-center gap-2 rounded-full border border-slate-800 bg-slate-950/80 px-3.5 py-1.5 text-xs text-slate-400">
              <Clock className="h-3.5 w-3.5 text-emerald-400" />
              Hora local detectada automáticamente:{" "}
              <span className="font-semibold text-slate-200">{detectedTz}</span>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-6 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-400"
              >
                Siguiente
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: Main Account & Balance (inspired by user's screenshot 1!) */}
        {step === 2 && currentAccount && (
          <div className="space-y-6">
            <div className="text-center">
              <h1 className="text-2xl font-bold text-white">
                Introduzca el balance de su cuenta principal
              </h1>
              <p className="mt-1 text-sm text-slate-400">
                Elige tu efectivo, banco o billetera móvil y escribe cuánto
                tienes hoy. Puedes añadir más cuentas ahora o después.
              </p>
            </div>

            {/* Tabs if multiple accounts drafted */}
            {accounts.length > 1 && (
              <div className="flex flex-wrap justify-center gap-2">
                {accounts.map((acc, idx) => (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                      idx === activeIndex
                        ? "border-emerald-400 bg-emerald-500/15 text-emerald-300"
                        : "border-slate-700 bg-slate-900 text-slate-300"
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: acc.color }}
                    />
                    {acc.name || `Cuenta ${idx + 1}`}
                    {accounts.length > 1 && (
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          removeAccount(idx);
                        }}
                        className="ml-1 text-slate-400 hover:text-rose-400"
                      >
                        <Trash2 className="h-3 w-3" />
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}

            {/* Bolivia quick bank/wallet presets */}
            <div>
              <p className="mb-2 text-center text-xs font-medium text-slate-400">
                Bancos y billeteras más usados:
              </p>
              <div className="flex flex-wrap justify-center gap-1.5">
                {BOLIVIA_ACCOUNT_PRESETS.map((preset) => {
                  const selected =
                    currentAccount.name.toLowerCase() ===
                    preset.name.toLowerCase();
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        updateAccount(activeIndex, {
                          name: preset.name,
                          type: preset.type,
                          color: preset.color,
                          icon: preset.icon,
                        })
                      }
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                        selected
                          ? "border-emerald-400 bg-emerald-500/15 text-white"
                          : "border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-600"
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: preset.color }}
                      />
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Clean centered balance input */}
            <div className="mx-auto max-w-sm space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-400">
                  Nombre de la cuenta
                </label>
                <input
                  type="text"
                  value={currentAccount.name}
                  onChange={(e) =>
                    updateAccount(activeIndex, { name: e.target.value })
                  }
                  placeholder="Ej. Efectivo, BCP, Banco Unión..."
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-center text-sm font-semibold text-white outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex items-end justify-center gap-3 pt-2">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  autoFocus
                  value={currentAccount.balance}
                  onChange={(e) =>
                    updateAccount(activeIndex, { balance: e.target.value })
                  }
                  placeholder="0.00"
                  className="w-48 border-b-2 border-emerald-500 bg-transparent pb-1.5 text-center text-4xl font-bold text-white outline-none placeholder:text-slate-600"
                />
                <span className="pb-2 text-lg font-bold text-emerald-400">
                  {currency}
                </span>
              </div>

              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={addAnotherAccount}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-slate-200 hover:border-emerald-500/60 hover:text-white"
                >
                  <Plus className="h-3.5 w-3.5 text-emerald-400" />
                  Agregar otro banco / efectivo
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between pt-4">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-4 py-2.5 text-sm text-slate-300 hover:bg-slate-800"
              >
                <ArrowLeft className="h-4 w-4" />
                Atrás
              </button>
              <button
                type="button"
                onClick={() => setStep(3)}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-6 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-400"
              >
                Siguiente
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: Mode + Daily Reminder */}
        {step === 3 && (
          <div className="space-y-6">
            <div className="text-center">
              <h1 className="text-2xl font-bold text-white">
                Personaliza tu espacio
              </h1>
              <p className="mt-1 text-sm text-slate-400">
                Puedes cambiar esto en cualquier momento desde Ajustes.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setEnableInventory(false)}
                className={`rounded-2xl border p-4 text-left transition ${
                  !enableInventory
                    ? "border-emerald-500 bg-emerald-500/10"
                    : "border-slate-800 bg-slate-950/60 hover:border-slate-600"
                }`}
              >
                <Landmark className="mb-2.5 h-5 w-5 text-sky-400" />
                <p className="text-sm font-bold text-white">
                  Solo Finanzas Personales
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Cuentas, gastos, gráficos, deudas y metas de ahorro con límite
                  diario.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setEnableInventory(true)}
                className={`rounded-2xl border p-4 text-left transition ${
                  enableInventory
                    ? "border-emerald-500 bg-emerald-500/10"
                    : "border-slate-800 bg-slate-950/60 hover:border-slate-600"
                }`}
              >
                <Package className="mb-2.5 h-5 w-5 text-emerald-400" />
                <p className="text-sm font-bold text-white">
                  Finanzas + Compra y Venta
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Todo lo anterior + compras por oportunidad o lotes (Marketplace,
                  TikTok, ferias), pagos divididos y ganancia neta real.
                </p>
              </button>
            </div>

            {/* Daily Reminder toggle */}
            <div className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-950/60 p-4 sm:flex-row sm:items-center sm:justify-between">
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={enableDailyReminder}
                  onChange={(e) => setEnableDailyReminder(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-emerald-500"
                />
                <div>
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-white">
                    <Bell className="h-4 w-4 text-amber-400" />
                    Recordatorio diario para anotar gastos
                  </span>
                  <span className="block text-xs text-slate-400">
                    Te avisaremos cada noche para que no se te escape ningún
                    gasto del día.
                  </span>
                </div>
              </label>

              {enableDailyReminder && (
                <input
                  type="time"
                  value={reminderHour}
                  onChange={(e) => setReminderHour(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white outline-none focus:border-emerald-500"
                />
              )}
            </div>

            {error && (
              <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-300">
                {error}
              </p>
            )}

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-4 py-2.5 text-sm text-slate-300 hover:bg-slate-800"
              >
                <ArrowLeft className="h-4 w-4" />
                Atrás
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleFinish}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-6 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
              >
                <Check className="h-4 w-4" />
                {saving ? "Preparando tu panel..." : "Empezar ahora"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
