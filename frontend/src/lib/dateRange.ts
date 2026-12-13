export function toLocalDateInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function getDefaultCustomRange(): { start: string; end: string } {
  const now = new Date();
  const firstOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  return {
    start: toLocalDateInputValue(firstOfMonth),
    end: toLocalDateInputValue(now),
  };
}

export function getPresetRange(
  preset: "last7" | "last15" | "lastMonth" | "last90",
): { start: string; end: string } {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (preset === "last7") {
    const start = new Date(today);
    start.setDate(start.getDate() - 6);
    return {
      start: toLocalDateInputValue(start),
      end: toLocalDateInputValue(today),
    };
  }

  if (preset === "last15") {
    const start = new Date(today);
    start.setDate(start.getDate() - 14);
    return {
      start: toLocalDateInputValue(start),
      end: toLocalDateInputValue(today),
    };
  }

  if (preset === "lastMonth") {
    const start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    const end = new Date(today.getFullYear(), today.getMonth(), 0);
    return {
      start: toLocalDateInputValue(start),
      end: toLocalDateInputValue(end),
    };
  }

  // last90
  const start = new Date(today);
  start.setDate(start.getDate() - 89);
  return {
    start: toLocalDateInputValue(start),
    end: toLocalDateInputValue(today),
  };
}

/**
 * Convierte "YYYY-MM-DD" al inicio exacto del día en la zona horaria local del dispositivo (ISO UTC).
 */
export function toStartOfDayIso(ymd: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(y, m - 1, d, 0, 0, 0, 0);
  return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
}

/**
 * Convierte "YYYY-MM-DD" al final exacto del día (23:59:59.999) en hora local (ISO UTC).
 */
export function toEndOfDayIso(ymd: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(y, m - 1, d, 23, 59, 59, 999);
  return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
}

export function formatCustomRangeLabel(startYmd: string, endYmd: string): string {
  const fmt = (ymd: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd;
    const [y, m, d] = ymd.split("-");
    return `${d}/${m}/${y}`;
  };
  if (startYmd && endYmd) {
    return `${fmt(startYmd)} al ${fmt(endYmd)}`;
  }
  if (startYmd) return `Desde ${fmt(startYmd)}`;
  if (endYmd) return `Hasta ${fmt(endYmd)}`;
  return "Rango personalizado";
}
