"use client";

const SOUND_PREF_KEY = "finly_notif_sound";

export function isNotificationSoundEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const val = window.localStorage.getItem(SOUND_PREF_KEY);
    return val !== "0";
  } catch {
    return true;
  }
}

export function setNotificationSoundEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SOUND_PREF_KEY, enabled ? "1" : "0");
  } catch {}
}

/**
 * Synthesizes a clean, subtle fintech two-note chime via Web Audio API
 * (zero external audio files needed, gracefully ignores autoplay restrictions).
 */
export function playNotificationChime(urgent = false, force = false): void {
  if (typeof window === "undefined") return;
  if (!force && !isNotificationSoundEnabled()) return;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = urgent ? [880, 1174.66] : [783.99, 1046.5]; // A5->D6 or G5->C6
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? "sine" : "triangle";
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);

      gain.gain.setValueAtTime(0.0001, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.24);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.26);
    });

    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Ignora silenciosamente si el navegador aún bloquea audio antes de un clic del usuario
  }
}

/**
 * Infers the most useful module destination for a custom reminder by title/notes.
 */
export function inferReminderHref(
  title: string,
  notes?: string | null,
): string {
  const text = `${title} ${notes ?? ""}`.toLowerCase();
  if (
    /internet|luz|agua|gas|alquiler|servicio|factura|plan|celular|wifi|cable|netflix|spotify/.test(
      text,
    )
  ) {
    return "/bills";
  }
  if (/cobrar|deuda|pr[eé]stamo|fiado|cliente|pagar a /.test(text)) {
    return "/debts";
  }
  if (/meta|objetivo|ahorro|ahorrar/.test(text)) {
    return "/goals";
  }
  if (/presupuesto|tope|categor[ií]a/.test(text)) {
    return "/categories";
  }
  if (/inventario|vender|venta|stock|equipo/.test(text)) {
    return "/resale";
  }
  return "/transactions";
}

/**
 * Shows a clickable browser/PWA notification that navigates directly to `href`.
 */
export async function showClickableNotification(opts: {
  title: string;
  body: string;
  href: string;
  tag?: string;
  onNavigate?: (href: string) => void;
}): Promise<void> {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;

  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg?.active) {
        await reg.showNotification(opts.title, {
          body: opts.body,
          icon: "/icon-192.png",
          badge: "/icon-192.png",
          tag: opts.tag,
          data: { url: opts.href },
        });
        return;
      }
    }
  } catch {
    // Fallback below
  }

  try {
    const n = new Notification(opts.title, {
      body: opts.body,
      icon: "/icon-192.png",
      tag: opts.tag,
    });
    n.onclick = () => {
      window.focus();
      if (opts.onNavigate) {
        opts.onNavigate(opts.href);
      } else {
        window.location.href = opts.href;
      }
      n.close();
    };
  } catch {}
}
