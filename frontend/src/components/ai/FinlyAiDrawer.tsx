"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowLeftRight,
  Bell,
  Check,
  CheckCircle2,
  HandCoins,
  Loader2,
  Mic,
  Send,
  Sparkles,
  Square,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import type {
  AccountItem,
  AiChatResponse,
  AiStatusResponse,
  AiUsageInfo,
  CategoryItem,
  Currency,
  ProposedAiAction,
  ReminderRepeat,
} from "@/types/finance";

interface FinlyAiDrawerProps {
  open: boolean;
  accounts: AccountItem[];
  categories: CategoryItem[];
  defaultCurrency?: Currency;
  userName?: string;
  onClose: () => void;
  onActionSaved: (toastMessage: string) => void;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  isAudio?: boolean;
  inScope?: boolean;
  proposedAction?: ProposedAiAction | null;
  actionState?: "pending" | "saving" | "saved" | "dismissed";
  actionError?: string | null;
}

const MAX_RECORD_SECONDS = 20;

const QUICK_PROMPTS = [
  "Hoy gasté 25 Bs en almuerzo con efectivo",
  "¿Qué deudas tengo y cuánto puedo gastar hoy?",
  "Si compro un producto en 200 Bs y lo vendo en 320 Bs, ¿cuál es mi ganancia y ROI?",
  "Recuérdame hoy a las 20:00 anotar mis gastos del día",
];

function toDateTimeLocalValue(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error("No se pudo leer el audio grabado."));
    reader.readAsDataURL(blob);
  });
}

function pickSupportedAudioMime(): string {
  if (typeof window === "undefined" || typeof MediaRecorder === "undefined") {
    return "audio/webm";
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return "";
}

export function FinlyAiDrawer({
  open,
  accounts,
  categories,
  defaultCurrency = "BOB",
  userName,
  onClose,
  onActionSaved,
}: FinlyAiDrawerProps) {
  const activeAccounts = accounts.filter((a) => !a.isArchived);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [usage, setUsage] = useState<AiUsageInfo | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const cancelRecordingRef = useRef(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    apiFetch<AiStatusResponse>("/ai/status")
      .then((res) => setUsage(res.usage))
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  function buildHistoryPayload() {
    return messages
      .filter((m) => m.text && m.inScope !== false)
      .slice(-4)
      .map((m) => ({
        role: m.role,
        text: m.text.slice(0, 350),
      }));
  }

  async function sendTextMessage(rawText?: string) {
    const clean = (rawText ?? input).trim();
    if (!clean || sending) return;
    setErrorBanner(null);
    setInput("");

    const userMsgId = `u-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: "user", text: clean },
    ]);
    setSending(true);

    try {
      const res = await apiFetch<AiChatResponse>("/ai/chat", {
        method: "POST",
        body: JSON.stringify({
          message: clean,
          history: buildHistoryPayload(),
        }),
      });
      setUsage(res.usage);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: res.reply,
          inScope: res.inScope,
          proposedAction: res.proposedAction,
          actionState: res.proposedAction ? "pending" : undefined,
          actionError: null,
        },
      ]);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "No se pudo consultar a Finly IA.";
      setErrorBanner(msg);
    } finally {
      setSending(false);
    }
  }

  async function sendAudioBlob(blob: Blob, mimeType: string) {
    if (sending) return;
    setErrorBanner(null);

    const userMsgId = `u-audio-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      {
        id: userMsgId,
        role: "user",
        text: "Escuchando nota de voz...",
        isAudio: true,
      },
    ]);
    setSending(true);

    try {
      const audioBase64 = await blobToBase64(blob);
      const res = await apiFetch<AiChatResponse>("/ai/chat", {
        method: "POST",
        body: JSON.stringify({
          audioBase64,
          audioMimeType: mimeType.split(";")[0] || "audio/webm",
          history: buildHistoryPayload(),
        }),
      });
      setUsage(res.usage);
      setMessages((prev) => [
        ...prev.map((m) =>
          m.id === userMsgId
            ? {
                ...m,
                text: res.transcript || "Nota de voz enviada",
              }
            : m,
        ),
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: res.reply,
          inScope: res.inScope,
          proposedAction: res.proposedAction,
          actionState: res.proposedAction ? "pending" : undefined,
          actionError: null,
        },
      ]);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "No se pudo procesar tu nota de voz.";
      setErrorBanner(msg);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === userMsgId ? { ...m, text: "Nota de voz (error al enviar)" } : m,
        ),
      );
    } finally {
      setSending(false);
    }
  }

  async function startRecording() {
    if (recording || sending) return;
    setErrorBanner(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setErrorBanner(
        "Tu navegador no permite grabar audio aquí. Puedes escribir tu mensaje abajo.",
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const mime = pickSupportedAudioMime();
      const recorder = mime
        ? new MediaRecorder(stream, { mimeType: mime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      cancelRecordingRef.current = false;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        if (recordTimerRef.current) {
          window.clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        setRecording(false);
        setRecordSeconds(0);

        if (cancelRecordingRef.current) return;
        const actualMime = recorder.mimeType || mime || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: actualMime });
        if (blob.size < 600) {
          setErrorBanner("El audio fue demasiado corto. Intenta hablar 1 segundo más.");
          return;
        }
        sendAudioBlob(blob, actualMime);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordSeconds(0);

      let elapsed = 0;
      recordTimerRef.current = window.setInterval(() => {
        elapsed += 1;
        setRecordSeconds(elapsed);
        if (elapsed >= MAX_RECORD_SECONDS) {
          recorder.stop();
        }
      }, 1000);
    } catch {
      setErrorBanner(
        "No diste permiso al micrófono. Habilítalo en el candado del navegador o escribe tu mensaje.",
      );
    }
  }

  function stopRecording(cancel = false) {
    cancelRecordingRef.current = cancel;
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      mediaRecorderRef.current.stop();
    }
  }

  function updateMessageAction(
    msgId: string,
    patch: Partial<ProposedAiAction>,
  ) {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId && m.proposedAction
          ? {
              ...m,
              proposedAction: { ...m.proposedAction, ...patch },
              actionError: null,
            }
          : m,
      ),
    );
  }

  function dismissAction(msgId: string) {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId ? { ...m, actionState: "dismissed" } : m,
      ),
    );
  }

  async function confirmAction(msgId: string, action: ProposedAiAction) {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId ? { ...m, actionState: "saving", actionError: null } : m,
      ),
    );

    try {
      let toastMsg = "Movimiento registrado desde Finly IA.";

      if (action.kind === "CREATE_TRANSACTION") {
        if (!action.accountId) {
          throw new Error("Selecciona una cuenta o banco antes de guardar.");
        }
        if (!action.amount || action.amount <= 0) {
          throw new Error("Ingresa un monto válido mayor a 0.");
        }
        await apiFetch("/transactions", {
          method: "POST",
          body: JSON.stringify({
            type: action.txType || "EXPENSE",
            amount: Number(action.amount),
            accountId: action.accountId,
            categoryId: action.categoryId || undefined,
            description: action.description?.trim() || undefined,
            notes: action.notes?.trim() || undefined,
            date: action.dateIso || new Date().toISOString(),
          }),
        });
        toastMsg =
          action.txType === "INCOME"
            ? `Ingreso de ${formatMoney(action.amount, action.currency || defaultCurrency)} guardado.`
            : `Gasto de ${formatMoney(action.amount, action.currency || defaultCurrency)} guardado.`;
      } else if (action.kind === "CREATE_TRANSFER") {
        if (
          !action.accountId ||
          !action.destinationAccountId ||
          action.accountId === action.destinationAccountId
        ) {
          throw new Error("Selecciona dos cuentas distintas para el traspaso.");
        }
        if (!action.amount || action.amount <= 0) {
          throw new Error("Ingresa un monto válido mayor a 0.");
        }
        const fromAcc = activeAccounts.find((a) => a.id === action.accountId);
        const toAcc = activeAccounts.find(
          (a) => a.id === action.destinationAccountId,
        );
        const crossCurrency =
          fromAcc && toAcc && fromAcc.currency !== toAcc.currency;
        if (crossCurrency && (!action.destinationAmount || action.destinationAmount <= 0)) {
          throw new Error(
            `Ingresa el monto que entra en ${toAcc.currency} (cambio de moneda).`,
          );
        }
        await apiFetch("/accounts/transfer", {
          method: "POST",
          body: JSON.stringify({
            fromAccountId: action.accountId,
            toAccountId: action.destinationAccountId,
            amount: Number(action.amount),
            destinationAmount: crossCurrency
              ? Number(action.destinationAmount)
              : undefined,
            description: action.description?.trim() || undefined,
            date: action.dateIso || new Date().toISOString(),
          }),
        });
        toastMsg = "Traspaso entre cuentas registrado.";
      } else if (action.kind === "CREATE_DEBT") {
        if (!action.personName?.trim() || action.personName.trim().length < 2) {
          throw new Error("Ingresa el nombre de la persona.");
        }
        if (!action.amount || action.amount <= 0) {
          throw new Error("Ingresa un monto válido mayor a 0.");
        }
        await apiFetch("/debts", {
          method: "POST",
          body: JSON.stringify({
            personName: action.personName.trim(),
            type: action.debtType || "RECEIVABLE",
            totalAmount: Number(action.amount),
            currency: action.currency || defaultCurrency,
            notes: action.notes?.trim() || undefined,
          }),
        });
        toastMsg = `Deuda con ${action.personName.trim()} registrada.`;
      } else if (action.kind === "CREATE_REMINDER") {
        if (
          !action.reminderTitle?.trim() ||
          action.reminderTitle.trim().length < 2
        ) {
          throw new Error("Ingresa el título del recordatorio.");
        }
        await apiFetch("/reminders", {
          method: "POST",
          body: JSON.stringify({
            title: action.reminderTitle.trim(),
            notes: action.notes?.trim() || undefined,
            remindAt: action.remindAtIso || new Date().toISOString(),
            repeat: action.reminderRepeat || "ONCE",
            isEnabled: true,
          }),
        });
        toastMsg = `Recordatorio "${action.reminderTitle.trim()}" programado.`;
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId ? { ...m, actionState: "saved", actionError: null } : m,
        ),
      );
      onActionSaved(toastMsg);
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                actionState: "pending",
                actionError:
                  err instanceof Error
                    ? err.message
                    : "No se pudo guardar la acción.",
              }
            : m,
        ),
      );
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-xs">
      <div
        className="flex h-[100dvh] w-full flex-col border-l border-slate-800 bg-[#0d1320] shadow-2xl sm:max-w-md"
        role="dialog"
        aria-label="Asistente Finly IA"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800/90 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500/25 to-cyan-500/25 text-emerald-300 ring-1 ring-emerald-500/35">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-white">Finly IA</h2>
                <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  Voz y Texto
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                {usage
                  ? `${usage.remaining} de ${usage.limit} consultas hoy`
                  : "Solo finanzas, inventario, deudas y metas"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setErrorBanner(null);
                }}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
                title="Limpiar conversación"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
              aria-label="Cerrar Finly IA"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
          {messages.length === 0 ? (
            <div className="space-y-4 pt-3">
              <div className="rounded-2xl border border-emerald-500/25 bg-gradient-to-br from-emerald-500/10 via-slate-900/80 to-cyan-500/10 p-4">
                <p className="text-sm font-semibold text-white">
                  ¡Hola{userName ? `, ${userName}` : ""}! Dime o escríbeme
                  cualquier movimiento o duda financiera.
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">
                  Puedo anotar gastos, ingresos, traspasos, deudas y recordatorios,
                  consultar tus saldos o calcular ganancias y ROI de tu inventario.
                </p>
              </div>

              <div>
                <p className="mb-2 text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
                  Prueba diciendo o tocando un ejemplo:
                </p>
                <div className="space-y-2">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendTextMessage(q)}
                      disabled={sending}
                      className="block w-full rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 text-left text-xs text-slate-200 transition hover:border-emerald-500/45 hover:bg-slate-900 disabled:opacity-50"
                    >
                      “{q}”
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${
                  m.role === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
                    m.role === "user"
                      ? "rounded-br-sm bg-emerald-500 font-medium text-slate-950"
                      : m.inScope === false
                        ? "rounded-bl-sm border border-amber-500/35 bg-amber-500/10 text-amber-200"
                        : "rounded-bl-sm border border-slate-800 bg-[#141c2c] text-slate-100"
                  }`}
                >
                  {m.isAudio && (
                    <span className="mb-1 inline-flex items-center gap-1 rounded-md bg-slate-950/20 px-1.5 py-0.5 text-[10px] font-semibold">
                      <Mic className="h-3 w-3" /> Nota de voz
                    </span>
                  )}
                  <p>{m.text}</p>
                </div>

                {/* Editable confirmation card */}
                {m.role === "assistant" && m.proposedAction && (
                  <ActionConfirmCard
                    action={m.proposedAction}
                    state={m.actionState || "pending"}
                    error={m.actionError || null}
                    accounts={activeAccounts}
                    categories={categories}
                    defaultCurrency={defaultCurrency}
                    onChange={(patch) => updateMessageAction(m.id, patch)}
                    onConfirm={() => confirmAction(m.id, m.proposedAction!)}
                    onDismiss={() => dismissAction(m.id)}
                  />
                )}
              </div>
            ))
          )}

          {sending && (
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
              <span>Finly IA está analizando tus datos...</span>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Error banner */}
        {errorBanner && (
          <div className="mx-4 mb-2 flex items-center justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            <span>{errorBanner}</span>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="shrink-0 text-rose-300 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Composer (Text or Voice Recorder) */}
        <div className="border-t border-slate-800/90 bg-[#0b101b] p-3">
          {recording ? (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/45 bg-rose-500/10 px-3.5 py-2.5">
              <div className="flex items-center gap-2.5">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-500" />
                <span className="text-xs font-semibold text-rose-200">
                  Grabando audio... 0:{String(recordSeconds).padStart(2, "0")} / 0:
                  {MAX_RECORD_SECONDS}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => stopRecording(true)}
                  className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => stopRecording(false)}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                >
                  <Square className="h-3 w-3 fill-current" />
                  Enviar
                </button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendTextMessage();
              }}
              className="flex items-center gap-2"
            >
              <button
                type="button"
                onClick={startRecording}
                disabled={sending}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-500/35 bg-emerald-500/15 text-emerald-300 transition hover:bg-emerald-500/25 disabled:opacity-50"
                title="Grabar nota de voz (máx. 20s)"
                aria-label="Grabar nota de voz"
              >
                <Mic className="h-4 w-4" />
              </button>

              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                maxLength={350}
                disabled={sending}
                placeholder="Escribe o dicta un movimiento, consulta tus saldos o calcula una ganancia..."
                className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-xs text-white outline-none transition placeholder:text-slate-500 focus:border-emerald-500 disabled:opacity-60"
              />

              <button
                type="submit"
                disabled={sending || !input.trim()}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-slate-950 transition hover:bg-emerald-400 disabled:opacity-40"
                aria-label="Enviar mensaje"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

interface ActionConfirmCardProps {
  action: ProposedAiAction;
  state: "pending" | "saving" | "saved" | "dismissed";
  error: string | null;
  accounts: AccountItem[];
  categories: CategoryItem[];
  defaultCurrency: Currency;
  onChange: (patch: Partial<ProposedAiAction>) => void;
  onConfirm: () => void;
  onDismiss: () => void;
}

function ActionConfirmCard({
  action,
  state,
  error,
  accounts,
  categories,
  defaultCurrency,
  onChange,
  onConfirm,
  onDismiss,
}: ActionConfirmCardProps) {
  if (state === "dismissed") {
    return (
      <p className="mt-1.5 text-[11px] text-slate-500 italic">
        Acción descartada.
      </p>
    );
  }

  if (state === "saved") {
    return (
      <div className="mt-2 inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300">
        <CheckCircle2 className="h-4 w-4" />
        ¡Guardado en tu cuenta de Finly!
      </div>
    );
  }

  const isTx = action.kind === "CREATE_TRANSACTION";
  const isTransfer = action.kind === "CREATE_TRANSFER";
  const isDebt = action.kind === "CREATE_DEBT";
  const isReminder = action.kind === "CREATE_REMINDER";

  const filteredCats = categories.filter(
    (c) => c.type === (action.txType === "INCOME" ? "INCOME" : "EXPENSE"),
  );

  const fromAcc = accounts.find((a) => a.id === action.accountId);
  const toAcc = accounts.find((a) => a.id === action.destinationAccountId);
  const crossCurrency =
    isTransfer && fromAcc && toAcc && fromAcc.currency !== toAcc.currency;

  const badgeIcon = isTx ? (
    action.txType === "INCOME" ? (
      <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
    ) : (
      <TrendingDown className="h-3.5 w-3.5 text-rose-400" />
    )
  ) : isTransfer ? (
    <ArrowLeftRight className="h-3.5 w-3.5 text-sky-400" />
  ) : isDebt ? (
    <HandCoins className="h-3.5 w-3.5 text-amber-400" />
  ) : (
    <Bell className="h-3.5 w-3.5 text-violet-400" />
  );

  const badgeTitle = isTx
    ? action.txType === "INCOME"
      ? "Confirmar Ingreso"
      : "Confirmar Gasto"
    : isTransfer
      ? "Confirmar Traspaso"
      : isDebt
        ? action.debtType === "PAYABLE"
          ? "Confirmar Deuda (Debo)"
          : "Confirmar Deuda (Me deben)"
        : "Confirmar Recordatorio";

  return (
    <div className="mt-2 w-full max-w-[94%] rounded-2xl border border-emerald-500/35 bg-[#101829] p-3.5 shadow-lg">
      <div className="mb-2.5 flex items-center gap-2">
        {badgeIcon}
        <span className="text-xs font-bold text-white">{badgeTitle}</span>
      </div>

      <div className="space-y-2.5 text-xs">
        {/* TRANSACTION FIELDS */}
        {isTx && (
          <>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[10px] text-slate-400">
                  Tipo
                </label>
                <select
                  value={action.txType || "EXPENSE"}
                  onChange={(e) => {
                    const nextType = e.target.value as "EXPENSE" | "INCOME";
                    const nextCat = categories.find((c) => c.type === nextType);
                    onChange({ txType: nextType, categoryId: nextCat?.id });
                  }}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500"
                >
                  <option value="EXPENSE">Gasto</option>
                  <option value="INCOME">Ingreso</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[10px] text-slate-400">
                  Monto ({fromAcc?.currency || action.currency || defaultCurrency})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={action.amount ?? ""}
                  onChange={(e) =>
                    onChange({ amount: Number(e.target.value) || 0 })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-white outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[10px] text-slate-400">
                  Cuenta / Banco
                </label>
                <select
                  value={action.accountId || ""}
                  onChange={(e) => {
                    const chosen = accounts.find((a) => a.id === e.target.value);
                    onChange({
                      accountId: e.target.value,
                      currency: chosen?.currency,
                    });
                  }}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.currency})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[10px] text-slate-400">
                  Categoría
                </label>
                <select
                  value={action.categoryId || ""}
                  onChange={(e) => onChange({ categoryId: e.target.value })}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500"
                >
                  <option value="">Sin categoría</option>
                  {filteredCats.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[10px] text-slate-400">
                Descripción
              </label>
              <input
                type="text"
                value={action.description || ""}
                onChange={(e) => onChange({ description: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500"
              />
            </div>
          </>
        )}

        {/* TRANSFER FIELDS */}
        {isTransfer && (
          <>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[10px] text-slate-400">
                  Desde cuenta
                </label>
                <select
                  value={action.accountId || ""}
                  onChange={(e) => onChange({ accountId: e.target.value })}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.currency})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[10px] text-slate-400">
                  Hacia cuenta
                </label>
                <select
                  value={action.destinationAccountId || ""}
                  onChange={(e) =>
                    onChange({ destinationAccountId: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.currency})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className={`grid gap-2 ${crossCurrency ? "grid-cols-2" : ""}`}>
              <div>
                <label className="mb-1 block text-[10px] text-slate-400">
                  Monto que sale ({fromAcc?.currency || defaultCurrency})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={action.amount ?? ""}
                  onChange={(e) =>
                    onChange({ amount: Number(e.target.value) || 0 })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-white outline-none focus:border-emerald-500"
                />
              </div>
              {crossCurrency && (
                <div>
                  <label className="mb-1 block text-[10px] text-slate-400">
                    Monto que entra ({toAcc?.currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={action.destinationAmount ?? ""}
                    onChange={(e) =>
                      onChange({
                        destinationAmount: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-white outline-none focus:border-emerald-500"
                  />
                </div>
              )}
            </div>
          </>
        )}

        {/* DEBT FIELDS */}
        {isDebt && (
          <>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[10px] text-slate-400">
                  Tipo
                </label>
                <select
                  value={action.debtType || "RECEIVABLE"}
                  onChange={(e) =>
                    onChange({
                      debtType: e.target.value as "RECEIVABLE" | "PAYABLE",
                    })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500"
                >
                  <option value="RECEIVABLE">Me deben</option>
                  <option value="PAYABLE">Yo debo</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[10px] text-slate-400">
                  Monto ({action.currency || defaultCurrency})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={action.amount ?? ""}
                  onChange={(e) =>
                    onChange({ amount: Number(e.target.value) || 0 })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-white outline-none focus:border-emerald-500"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[10px] text-slate-400">
                Persona
              </label>
              <input
                type="text"
                value={action.personName || ""}
                onChange={(e) => onChange({ personName: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500"
              />
            </div>
          </>
        )}

        {/* REMINDER FIELDS */}
        {isReminder && (
          <>
            <div>
              <label className="mb-1 block text-[10px] text-slate-400">
                Recordatorio
              </label>
              <input
                type="text"
                value={action.reminderTitle || ""}
                onChange={(e) => onChange({ reminderTitle: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500"
              />
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[10px] text-slate-400">
                  Fecha y hora
                </label>
                <input
                  type="datetime-local"
                  value={toDateTimeLocalValue(action.remindAtIso)}
                  onChange={(e) => {
                    const d = new Date(e.target.value);
                    if (!Number.isNaN(d.getTime())) {
                      onChange({ remindAtIso: d.toISOString() });
                    }
                  }}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] text-white outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] text-slate-400">
                  Repetir
                </label>
                <select
                  value={action.reminderRepeat || "ONCE"}
                  onChange={(e) =>
                    onChange({
                      reminderRepeat: e.target.value as ReminderRepeat,
                    })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white outline-none focus:border-emerald-500"
                >
                  <option value="ONCE">Una vez</option>
                  <option value="DAILY">Todos los días</option>
                  <option value="WEEKLY">Cada semana</option>
                  <option value="MONTHLY">Cada mes</option>
                </select>
              </div>
            </div>
          </>
        )}

        {error && (
          <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-300">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={state === "saving"}
            onClick={onDismiss}
            className="rounded-lg border border-slate-700 px-3 py-1.5 text-[11px] font-medium text-slate-300 hover:bg-slate-800 disabled:opacity-50"
          >
            Descartar
          </button>
          <button
            type="button"
            disabled={state === "saving"}
            onClick={onConfirm}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-[11px] font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
          >
            {state === "saving" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
            {state === "saving" ? "Guardando..." : "Confirmar y guardar"}
          </button>
        </div>
      </div>
    </div>
  );
}
