// Time-zone helpers that work in both the Worker and the browser (Intl only, no libraries).

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string): Intl.DateTimeFormat {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      weekday: 'short',
    });
    fmtCache.set(tz, f);
  }
  return f;
}

const WD: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export interface ZParts {
  y: number;
  m: number; // 1-12
  d: number;
  h: number;
  min: number;
  wd: number; // 0=Sun
}

export function zparts(ms: number, tz: string): ZParts {
  const p: Record<string, string> = {};
  for (const part of fmt(tz).formatToParts(new Date(ms))) p[part.type] = part.value;
  return {
    y: +p.year,
    m: +p.month,
    d: +p.day,
    h: +p.hour % 24,
    min: +p.minute,
    wd: WD[p.weekday] ?? 0,
  };
}

/** Offset of tz from UTC at instant ms, in ms (local - utc). */
function offsetAt(ms: number, tz: string): number {
  const p = zparts(ms, tz);
  const sec = new Date(ms).getUTCSeconds();
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, sec);
  return asUtc - (ms - (ms % 1000));
}

/** UTC instant of local wall-clock time y-m-d 00:00 in tz. */
export function localMidnight(y: number, m: number, d: number, tz: string): number {
  const guess = Date.UTC(y, m - 1, d);
  let t = guess - offsetAt(guess, tz);
  t = guess - offsetAt(t, tz);
  return t;
}

export function startOfDay(ms: number, tz: string): number {
  const p = zparts(ms, tz);
  return localMidnight(p.y, p.m, p.d, tz);
}

export function startOfWeek(ms: number, tz: string, weekStart: number): number {
  const p = zparts(ms, tz);
  const back = (p.wd - weekStart + 7) % 7;
  const base = new Date(Date.UTC(p.y, p.m - 1, p.d - back));
  return localMidnight(base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate(), tz);
}

export function startOfMonth(ms: number, tz: string): number {
  const p = zparts(ms, tz);
  return localMidnight(p.y, p.m, 1, tz);
}

export function startOfYear(ms: number, tz: string): number {
  const p = zparts(ms, tz);
  return localMidnight(p.y, 1, 1, tz);
}

/** "YYYY-MM-DD" in tz. */
export function dayKey(ms: number, tz: string): string {
  const p = zparts(ms, tz);
  return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}

/** Add n days to a "YYYY-MM-DD" key (calendar arithmetic, tz-independent). */
export function addDays(key: string, n: number): string {
  const [y, m, d] = key.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

/** Weekday (0=Sun) of a "YYYY-MM-DD" key. */
export function keyWeekday(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function daysBetween(a: string, b: string): number {
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

export const DAY = 86400000;

/** Counts from around New Year are kept all year, because every year's total is measured from them. Every time zone's
 * 1 January begins within this window. (Two days late on purpose: the old year isn't over everywhere at once.) */
export function newYearWindow(now: number): [number, number] {
  const y = Date.UTC(new Date(now - 2 * DAY).getUTCFullYear(), 0, 1);
  return [y - 15 * 3600_000, y + 15 * 3600_000];
}

export function validTz(tz: unknown): tz is string {
  if (typeof tz !== 'string' || !tz || tz.length > 64) return false;
  try {
    fmt(tz);
    return true;
  } catch {
    return false;
  }
}

export type Span = 'day' | 'week' | 'month';

/** Name of the local period containing ms: "YYYY-MM-DD" (day, or first day of the week) or "YYYY-MM". */
export function spanKey(span: Span, ms: number, tz: string, weekStart: number): string {
  const k = dayKey(ms, tz);
  if (span === 'month') return k.slice(0, 7);
  return span === 'day' ? k : addDays(k, -((keyWeekday(k) - weekStart + 7) % 7));
}

/** The period n steps after (or before) a key. */
export function shiftSpan(span: Span, key: string, n: number): string {
  if (span !== 'month') return addDays(key, span === 'day' ? n : 7 * n);
  const [y, m] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}

/** The instant a period begins in tz. */
export function spanStart(key: string, tz: string): number {
  const [y, m, d = 1] = key.split('-').map(Number);
  return localMidnight(y, m, d, tz);
}
