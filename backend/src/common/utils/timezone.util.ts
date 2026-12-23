export function sanitizeTimeZone(tz?: string | null): string {
  const candidate = tz?.trim();
  if (!candidate) return 'America/La_Paz';
  try {
    Intl.DateTimeFormat('en-US', { timeZone: candidate });
    return candidate;
  } catch {
    return 'America/La_Paz';
  }
}

interface WallParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export function getWallClockParts(date: Date, timeZone: string): WallParts {
  const tz = sanitizeTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const map: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = Number(part.value);
    }
  }

  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour === 24 ? 0 : map.hour,
    minute: map.minute,
    second: map.second,
  };
}

export function wallClockToUtcDate(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  ms: number,
  timeZone: string,
): Date {
  const tz = sanitizeTimeZone(timeZone);
  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, second, ms);

  const computeOffset = (utcMs: number) => {
    const p = getWallClockParts(new Date(utcMs), tz);
    const wallAsUtc = Date.UTC(
      p.year,
      p.month - 1,
      p.day,
      p.hour,
      p.minute,
      p.second,
      ms,
    );
    return wallAsUtc - utcMs;
  };

  const firstPass = targetAsUtc - computeOffset(targetAsUtc);
  const secondPass = targetAsUtc - computeOffset(firstPass);
  return new Date(secondPass);
}

export function formatLocalDateKey(date: Date, timeZone: string): string {
  const p = getWallClockParts(date, timeZone);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/**
 * Computes exact whole calendar days between `now` and `targetDate`
 * in the user's IANA timezone (e.g. America/La_Paz).
 * Positive = future days left, 0 = today, negative = days overdue.
 */
export function diffCalendarDaysInTimeZone(
  targetDate: Date,
  now: Date = new Date(),
  timeZone?: string | null,
): number {
  const tz = sanitizeTimeZone(timeZone);
  const todayParts = getWallClockParts(now, tz);
  const targetParts = getWallClockParts(targetDate, tz);
  const todayUtcMs = Date.UTC(
    todayParts.year,
    todayParts.month - 1,
    todayParts.day,
  );
  const targetUtcMs = Date.UTC(
    targetParts.year,
    targetParts.month - 1,
    targetParts.day,
  );
  return Math.round((targetUtcMs - todayUtcMs) / 86_400_000);
}

export function getTimeZoneBoundaries(
  timeZone?: string | null,
  now: Date = new Date(),
) {
  const tz = sanitizeTimeZone(timeZone);
  const p = getWallClockParts(now, tz);

  // Day of week in user's timezone (0=Sun, 1=Mon ... 6=Sat)
  const localDayOfWeek = new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
  const diffToMonday = localDayOfWeek === 0 ? 6 : localDayOfWeek - 1;
  const daysInMonth = new Date(Date.UTC(p.year, p.month, 0)).getUTCDate();
  const daysRemainingInMonth = Math.max(1, daysInMonth - p.day + 1);

  const startOfToday = wallClockToUtcDate(p.year, p.month, p.day, 0, 0, 0, 0, tz);
  const endOfToday = wallClockToUtcDate(p.year, p.month, p.day, 23, 59, 59, 999, tz);

  const mondayUtc = new Date(Date.UTC(p.year, p.month - 1, p.day - diffToMonday));
  const startOfWeek = wallClockToUtcDate(
    mondayUtc.getUTCFullYear(),
    mondayUtc.getUTCMonth() + 1,
    mondayUtc.getUTCDate(),
    0,
    0,
    0,
    0,
    tz,
  );

  const startOfMonth = wallClockToUtcDate(p.year, p.month, 1, 0, 0, 0, 0, tz);
  const endOfMonth = wallClockToUtcDate(
    p.year,
    p.month,
    daysInMonth,
    23,
    59,
    59,
    999,
    tz,
  );

  const thirtyDaysAgoUtc = new Date(Date.UTC(p.year, p.month - 1, p.day - 30));
  const last30DaysStart = wallClockToUtcDate(
    thirtyDaysAgoUtc.getUTCFullYear(),
    thirtyDaysAgoUtc.getUTCMonth() + 1,
    thirtyDaysAgoUtc.getUTCDate(),
    0,
    0,
    0,
    0,
    tz,
  );

  return {
    timeZone: tz,
    localYear: p.year,
    localMonth: p.month,
    localDay: p.day,
    daysInMonth,
    daysRemainingInMonth,
    startOfToday,
    endOfToday,
    startOfWeek,
    startOfMonth,
    endOfMonth,
    last30DaysStart,
  };
}
