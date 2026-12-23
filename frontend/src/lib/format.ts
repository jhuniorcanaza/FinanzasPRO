import type { AccountType, Currency } from "@/types/finance";

export function formatMoney(
  amount: number,
  currency: Currency = "BOB",
  hidden = false,
): string {
  if (hidden) {
    return currency === "USD" ? "$ ••••• USD" : "••••• Bs";
  }
  const safe =
    !Number.isFinite(amount) || Math.abs(amount) < 0.005 ? 0 : amount;
  const formatted = new Intl.NumberFormat("es-BO", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);

  return currency === "USD" ? `$ ${formatted} USD` : `${formatted} Bs`;
}

/**
 * Masks monetary amounts embedded inside server-generated text strings
 * (e.g. automatic alert subtitles like "Vencido hace 5 días · ~478 Bs")
 * when Privacy Mode is enabled.
 */
export function maskMoneyInText(text: string, hidden = false): string {
  if (!hidden || !text) return text;
  return text.replace(
    /~?\d+(?:[.,]\d+)?(?:\s+de\s+\d+(?:[.,]\d+)?)?\s*(?:Bs|USD|BOB)(?:\/mes)?/gi,
    "•••••",
  );
}

/**
 * Converts an ISO timestamp into a YYYY-MM-DD value in the user's local
 * timezone (never UTC), preventing off-by-one date shifts in <input type="date">.
 */
export function toLocalDateInput(iso?: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function toLocalDateTimeInput(iso?: string | null): string {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) return "";
  const tzOffsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - tzOffsetMs).toISOString().slice(0, 16);
}

const FRIENDLY_TZ_LABELS: Record<string, string> = {
  "America/La_Paz": "Bolivia (La Paz · UTC-4)",
  "America/Lima": "Perú (Lima · UTC-5)",
  "America/Santiago": "Chile (Santiago)",
  "America/Argentina/Buenos_Aires": "Argentina (Buenos Aires)",
  "America/Bogota": "Colombia (Bogotá · UTC-5)",
  "America/Mexico_City": "México (CDMX)",
  "America/Sao_Paulo": "Brasil (São Paulo)",
  "Europe/Madrid": "España (Madrid)",
};

export function formatFriendlyTimeZone(tz?: string | null): string {
  const raw = tz?.trim();
  if (!raw) return "Bolivia (La Paz · UTC-4)";
  if (FRIENDLY_TZ_LABELS[raw]) return FRIENDLY_TZ_LABELS[raw];
  const city = raw.split("/").pop()?.replace(/_/g, " ") || raw;
  return city;
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  // Usa la zona horaria exacta del dispositivo/país del usuario
  return new Intl.DateTimeFormat(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
) {
  const escapeCell = (cell: string | number | null | undefined) => {
    const str = cell === null || cell === undefined ? "" : String(cell);
    if (/[",\n;]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvLines = [
    headers.map(escapeCell).join(","),
    ...rows.map((row) => row.map(escapeCell).join(",")),
  ];
  // UTF-8 BOM so Excel opens Spanish accents (á, é, í, ó, ú, ñ) cleanly
  const blob = new Blob(["\uFEFF" + csvLines.join("\r\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  BANK: "Banco / Tarjeta Débito",
  CASH: "Efectivo",
  WALLET: "Billetera QR / Móvil",
  CREDIT_CARD: "Tarjeta de Crédito",
  SAVINGS: "Caja de Ahorro",
};

export const BOLIVIA_ACCOUNT_PRESETS: Array<{
  label: string;
  name: string;
  type: AccountType;
  color: string;
  icon: string;
}> = [
  { label: "Efectivo", name: "Efectivo", type: "CASH", color: "#10b981", icon: "banknote" },
  { label: "BCP", name: "BCP", type: "BANK", color: "#f97316", icon: "landmark" },
  { label: "Banco Unión", name: "Banco Unión", type: "BANK", color: "#0284c7", icon: "landmark" },
  { label: "Yape / QR", name: "Yape / QR", type: "WALLET", color: "#8b5cf6", icon: "smartphone" },
  { label: "BMSC", name: "Banco Mercantil (BMSC)", type: "BANK", color: "#16a34a", icon: "landmark" },
  { label: "Banco Ganadero", name: "Banco Ganadero", type: "BANK", color: "#0ea5e9", icon: "landmark" },
  { label: "Banco Bisa", name: "Banco Bisa", type: "BANK", color: "#2563eb", icon: "landmark" },
  { label: "Banco Económico", name: "Banco Económico", type: "BANK", color: "#ef4444", icon: "landmark" },
  { label: "Tigo Money", name: "Tigo Money", type: "WALLET", color: "#0369a1", icon: "smartphone" },
];

export function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("invalid login credentials")) {
    return "Correo o contraseña incorrectos.";
  }
  if (lower.includes("email not confirmed")) {
    return "Tu correo aún no está confirmado. Revisa tu bandeja de entrada o desactiva 'Confirm email' en Supabase para pruebas locales.";
  }
  if (lower.includes("user already registered")) {
    return "Ya existe una cuenta registrada con ese correo electrónico.";
  }
  if (lower.includes("password should be at least")) {
    return "La contraseña debe tener al menos 6 caracteres.";
  }
  if (lower.includes("unable to validate email") || lower.includes("invalid format")) {
    return "Ingresa un correo electrónico válido.";
  }
  if (lower.includes("rate limit")) {
    return "Demasiados intentos seguidos. Espera unos segundos e intenta de nuevo.";
  }
  return message;
}
