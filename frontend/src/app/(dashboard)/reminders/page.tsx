"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  Bell,
  BellRing,
  CalendarClock,
  Check,
  CheckCircle2,
  Loader2,
  Plus,
  Repeat,
  Trash2,
  X,
} from "lucide-react";
import { useUserProfile } from "@/components/UserProfileContext";
import { apiFetch, getCachedApi } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import type {
  ReminderItem,
  ReminderRepeat,
  RemindersResponse,
} from "@/types/finance";

const REPEAT_LABELS: Record<ReminderRepeat, string> = {
  ONCE: "Una vez",
  DAILY: "Todos los días",
  WEEKLY: "Cada semana",
  MONTHLY: "Cada mes",
};

function defaultDateTimeInput(): string {
  const d = new Date();
  d.setHours(20, 0, 0, 0);
  if (d <= new Date()) d.setDate(d.getDate() + 1);
  const tzOffsetMs = d.getTimezoneOffset() * 60_000;
  return new Date(d.getTime() - tzOffsetMs).toISOString().slice(0, 16);
}

export default function RemindersPage() {
  const { refreshShellStats } = useUserProfile();
  const [data, setData] = useState<RemindersResponse | null>(() =>
    getCachedApi<RemindersResponse>("/reminders"),
  );
  const [loading, setLoading] = useState(
    () => !getCachedApi<RemindersResponse>("/reminders"),
  );
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [permission, setPermission] = useState<string>("default");
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [remindAt, setRemindAt] = useState(defaultDateTimeInput());
  const [repeat, setRepeat] = useState<ReminderRepeat>("DAILY");
  const [saving, setSaving] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 4000);
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      setPermission(Notification.permission);
    }
  }, []);

  const loadReminders = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch<RemindersResponse>("/reminders");
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudieron cargar los recordatorios.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReminders();
  }, [loadReminders]);

  async function requestNotificationPermission() {
    if (typeof window === "undefined" || !("Notification" in window)) {
      showToast("Este navegador no soporta notificaciones del sistema.");
      return;
    }
    const result = await Notification.requestPermission();
    setPermission(result);
    if (result === "granted") {
      new Notification("¡Notificaciones activadas en Finly!", {
        body: "Ahora te avisaremos cuando llegue la hora de tus recordatorios.",
        icon: "/icon-192.png",
      });
      showToast("¡Notificaciones activadas correctamente!");
    } else {
      showToast("Permiso de notificaciones denegado en el navegador.");
    }
  }

  function sendTestNotification() {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission === "granted") {
      new Notification("Finly — Prueba de recordatorio", {
        body: "No olvides anotar tus pasajes, compras o ventas de hoy.",
        icon: "/icon-192.png",
      });
    }
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (title.trim().length < 2) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch("/reminders", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          notes: notes.trim() || undefined,
          remindAt: new Date(remindAt).toISOString(),
          repeat,
          isEnabled: true,
        }),
      });
      setModalOpen(false);
      setTitle("");
      setNotes("");
      setRemindAt(defaultDateTimeInput());
      showToast("Recordatorio creado.");
      await Promise.all([loadReminders(), refreshShellStats()]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo guardar el recordatorio.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle(item: ReminderItem) {
    try {
      await apiFetch(`/reminders/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isEnabled: !item.isEnabled }),
      });
      await Promise.all([loadReminders(), refreshShellStats()]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo cambiar el estado.",
      );
    }
  }

  async function handleAck(item: ReminderItem) {
    try {
      await apiFetch(`/reminders/${item.id}/acknowledge`, { method: "POST" });
      showToast(
        item.repeat === "ONCE"
          ? "Recordatorio completado."
          : "Marcado como visto y reprogramado para la próxima fecha.",
      );
      await Promise.all([loadReminders(), refreshShellStats()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al actualizar.");
    }
  }

  async function handleDelete(item: ReminderItem) {
    try {
      await apiFetch(`/reminders/${item.id}`, { method: "DELETE" });
      showToast("Recordatorio eliminado.");
      await Promise.all([loadReminders(), refreshShellStats()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al eliminar.");
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Recordatorios y Notificaciones
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Programa avisos diarios para anotar gastos o recordatorios de pagos
            y cobros con la hora exacta de tu país.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
        >
          <Plus className="h-4 w-4" />
          Nuevo recordatorio
        </button>
      </div>

      {/* Browser / PWA Notification Permission Card */}
      <section className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-[#121826] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
            <BellRing className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-semibold text-white">
              Notificaciones en este dispositivo:{" "}
              <span
                className={
                  permission === "granted"
                    ? "text-emerald-400"
                    : permission === "denied"
                      ? "text-rose-400"
                      : "text-amber-300"
                }
              >
                {permission === "granted"
                  ? "Activadas"
                  : permission === "denied"
                    ? "Bloqueadas en navegador"
                    : "Sin activar"}
              </span>
            </p>
            <p className="text-xs text-slate-400">
              Recibe alertas en tu celular o PC cuando llegue la hora de un
              recordatorio.
            </p>
          </div>
        </div>

        <div className="flex gap-2">
          {permission === "granted" ? (
            <button
              type="button"
              onClick={sendTestNotification}
              className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
            >
              Probar aviso
            </button>
          ) : (
            <button
              type="button"
              onClick={requestNotificationPermission}
              className="rounded-lg bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300"
            >
              Activar notificaciones
            </button>
          )}
        </div>
      </section>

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

      {/* Reminders List (inspired by user's screenshot 4) */}
      {loading ? (
        <div className="flex items-center justify-center py-16 text-sm text-slate-400">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-400" />
          Cargando recordatorios...
        </div>
      ) : !data || data.items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-700 bg-[#121826]/70 p-10 text-center">
          <Bell className="mx-auto mb-3 h-8 w-8 text-emerald-400" />
          <h3 className="text-base font-semibold text-white">
            No tienes recordatorios configurados
          </h3>
          <p className="mt-1 text-sm text-slate-400">
            Crea un recordatorio diario (ej. a las 20:00) para anotar tus gastos
            o avisos de pagos mensuales.
          </p>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
          >
            <Plus className="h-4 w-4" />
            Crear primer recordatorio
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {data.items.map((item) => (
            <div
              key={item.id}
              className={`flex flex-col gap-3 rounded-2xl border p-4 transition sm:flex-row sm:items-center sm:justify-between ${
                item.isDue
                  ? "border-amber-500/50 bg-amber-500/10"
                  : item.isEnabled
                    ? "border-slate-800 bg-[#121826]"
                    : "border-slate-800/70 bg-[#121826]/60 opacity-65"
              }`}
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-base font-bold text-white">{item.title}</p>
                  {item.isDue && (
                    <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-slate-950">
                      ¡Pendiente ahora!
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-300">
                    <Repeat className="h-3 w-3" />
                    {REPEAT_LABELS[item.repeat]}
                  </span>
                </div>

                <p className="flex items-center gap-1.5 text-xs text-slate-400">
                  <CalendarClock className="h-3.5 w-3.5 text-emerald-400" />
                  {formatDateTime(item.remindAt)}
                </p>
                {item.notes && (
                  <p className="text-xs text-slate-300">{item.notes}</p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5">
                {item.isDue && (
                  <button
                    type="button"
                    onClick={() => handleAck(item)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Listo
                  </button>
                )}

                {/* Switch ON / OFF */}
                <button
                  type="button"
                  role="switch"
                  aria-checked={item.isEnabled}
                  onClick={() => handleToggle(item)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition ${
                    item.isEnabled ? "bg-emerald-500" : "bg-slate-700"
                  }`}
                  title={item.isEnabled ? "Desactivar" : "Activar"}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${
                      item.isEnabled ? "translate-x-6" : "translate-x-1"
                    }`}
                  />
                </button>

                <button
                  type="button"
                  onClick={() => handleDelete(item)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                  title="Eliminar recordatorio"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Reminder Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#121826] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">
                Nuevo recordatorio
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mb-4 flex flex-wrap gap-1.5">
              {[
                { label: "Gastos del día (Diario)", t: "Anotar mis gastos del día", r: "DAILY" as ReminderRepeat },
                { label: "Pagar Internet (Mensual)", t: "Pagar factura de Internet", r: "MONTHLY" as ReminderRepeat },
                { label: "Cobrar venta pendiente", t: "Cobrar saldo pendiente de cliente", r: "ONCE" as ReminderRepeat },
              ].map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setTitle(p.t);
                    setRepeat(p.r);
                  }}
                  className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300 hover:border-emerald-500/60"
                >
                  {p.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Título del aviso
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej. Anotar gastos del día / Pagar plan móvil"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Fecha y hora local
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={remindAt}
                    onChange={(e) => setRemindAt(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Frecuencia
                  </label>
                  <select
                    value={repeat}
                    onChange={(e) =>
                      setRepeat(e.target.value as ReminderRepeat)
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                  >
                    <option value="ONCE">Una sola vez</option>
                    <option value="DAILY">Todos los días</option>
                    <option value="WEEKLY">Cada semana</option>
                    <option value="MONTHLY">Cada mes</option>
                  </select>
                </div>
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
                  placeholder="Detalle o monto a recordar"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-emerald-500 px-5 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  {saving ? "Guardando..." : "Crear aviso"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
