// All personal statistics are computed in the browser from the compact session list.
import type { SessionRow } from '../../shared/types';
import { DAY, addDays, dayKey, keyWeekday, localMidnight, startOfMonth, startOfWeek, zparts } from '../../shared/time';

export interface S {
  start: number;
  dur: number; // minutes
  completed: boolean;
  joined: number | null; // ms
  partner: string | null;
  title: string | null;
  requested: number | null;
  day: string;
  hour: number;
  lateSec: number | null; // relative to max(start, booked time)
  missed: boolean; // never joined, session is over
  gone: boolean; // missed, and then removed by Focusmate (no longer in its API)
  upcoming: boolean;
}

export interface Settings {
  tz: string;
  weekStart: number;
  dailySessions: number;
  dailyMinutes: number;
}

export const LATE_SEC = 120;

export function prepare(rows: SessionRow[], tz: string, gone: boolean[] = [], now = Date.now()): S[] {
  return rows.map(([start, dur, comp, delay, partner, title, requested], i) => {
    const joined = delay == null ? null : start + delay * 1000;
    const ref = Math.max(start, requested ?? 0);
    const p = zparts(start, tz);
    const end = start + dur * 60000;
    return {
      start,
      dur,
      completed: comp === 1,
      joined,
      partner,
      title,
      requested,
      day: `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`,
      hour: p.h,
      lateSec: joined == null ? null : Math.round((joined - ref) / 1000),
      missed: !!gone[i] || (joined == null && end < now), // a vanished no-show is final at once
      gone: !!gone[i],
      upcoming: start > now,
    };
  });
}

export interface DayAgg {
  sessions: number;
  minutes: number;
}

export function byDay(ss: S[]): Map<string, DayAgg> {
  const m = new Map<string, DayAgg>();
  for (const s of ss) {
    if (!s.completed) continue;
    const a = m.get(s.day) ?? { sessions: 0, minutes: 0 };
    a.sessions++;
    a.minutes += s.dur;
    m.set(s.day, a);
  }
  return m;
}

export interface Streak {
  current: number;
  record: number;
  recordFrom: string | null;
  recordTo: string | null;
  aliveToday: boolean; // today already counts
}

/** Consecutive-day streak where weekend days are optional: they count when you do a session and never
 * break the streak when you don't (same rule FocusBeacon uses). Today not done yet never breaks it. */
function dayStreak(days: Map<string, DayAgg>, ok: (a: DayAgg) => boolean, today: string): Streak {
  const keys = [...days.keys()].filter((k) => ok(days.get(k)!)).sort();
  const set = new Set(keys);
  let record = 0;
  let recordFrom: string | null = null;
  let recordTo: string | null = null;
  let run = 0;
  let runFrom = '';
  if (keys.length) {
    for (let k = keys[0]; k <= today; k = addDays(k, 1)) {
      if (set.has(k)) {
        if (run === 0) runFrom = k;
        run++;
        if (run >= record) {
          record = run;
          recordFrom = runFrom;
          recordTo = k;
        }
      } else if (k === today) {
        // today is still open
      } else {
        const wd = keyWeekday(k);
        if (wd !== 0 && wd !== 6) run = 0;
      }
    }
  }
  return { current: run, record, recordFrom, recordTo, aliveToday: set.has(today) };
}

function bucketStreak(dayKeys: string[], bucketOf: (k: string) => string, current: string, prevOf: (b: string) => string): number {
  const set = new Set(dayKeys.map(bucketOf));
  let b = set.has(current) ? current : prevOf(current);
  let n = 0;
  while (set.has(b)) {
    n++;
    b = prevOf(b);
  }
  return n;
}

export interface Streaks {
  daily: Streak;
  goal: Streak;
  weekly: number;
  monthly: number;
}

export function streaks(ss: S[], st: Settings, now = Date.now()): Streaks {
  const days = byDay(ss);
  const today = dayKey(now, st.tz);
  const daily = dayStreak(days, (a) => a.sessions > 0, today);
  const goal = dayStreak(days, (a) => a.sessions >= st.dailySessions || a.minutes >= st.dailyMinutes, today);
  const weekOf = (k: string) => addDays(k, -((keyWeekday(k) - st.weekStart + 7) % 7));
  const keys = [...days.keys()];
  const weekly = bucketStreak(keys, weekOf, weekOf(today), (w) => addDays(w, -7));
  const monthOf = (k: string) => k.slice(0, 7);
  const prevMonth = (m: string) => {
    const [y, mo] = m.split('-').map(Number);
    return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, '0')}`;
  };
  const monthly = bucketStreak(keys, monthOf, monthOf(today), prevMonth);
  return { daily, goal, weekly, monthly };
}

export interface PeriodStats {
  sessions: number;
  minutes: number;
  partners: number;
  repeatPartners: number;
  missed: S[];
  late: number;
  joined: number;
  byHour: number[];
  completedList: S[];
  booked: number;
}

export function periodStats(ss: S[], from: number, to: number): PeriodStats {
  const inRange = ss.filter((s) => s.start >= from && s.start < to);
  const done = inRange.filter((s) => s.completed);
  const counts = new Map<string, number>();
  for (const s of done) if (s.partner) counts.set(s.partner, (counts.get(s.partner) ?? 0) + 1);
  const byHour = new Array(24).fill(0);
  for (const s of done) byHour[s.hour]++;
  const joined = inRange.filter((s) => s.joined != null);
  return {
    sessions: done.length,
    minutes: done.reduce((a, s) => a + s.dur, 0),
    partners: counts.size,
    repeatPartners: [...counts.values()].filter((n) => n > 1).length,
    missed: inRange.filter((s) => s.missed),
    late: joined.filter((s) => (s.lateSec ?? 0) > LATE_SEC).length,
    joined: joined.length,
    byHour,
    completedList: done,
    booked: inRange.filter((s) => !s.upcoming).length,
  };
}

export type Unit = 'day' | 'week' | 'month' | 'year' | 'lifetime';

/** [from, to) for the period containing `anchor`, shifted by `offset` periods. */
export function periodRange(unit: Unit, offset: number, st: Settings, now = Date.now(), firstMs = now): [number, number] {
  const tz = st.tz;
  const p = zparts(now, tz);
  if (unit === 'lifetime') return [Math.min(firstMs, now) - DAY, now + 366 * DAY];
  if (unit === 'day') {
    const k = addDays(dayKey(now, tz), offset);
    const [y, m, d] = k.split('-').map(Number);
    const n = addDays(k, 1).split('-').map(Number);
    return [localMidnight(y, m, d, tz), localMidnight(n[0], n[1], n[2], tz)];
  }
  if (unit === 'week') {
    const base = startOfWeek(now, tz, st.weekStart);
    const k = addDays(dayKey(base + 6 * 3600000, tz), offset * 7);
    const e = addDays(k, 7);
    const [y, m, d] = k.split('-').map(Number);
    const [y2, m2, d2] = e.split('-').map(Number);
    return [localMidnight(y, m, d, tz), localMidnight(y2, m2, d2, tz)];
  }
  if (unit === 'month') {
    const idx = p.y * 12 + (p.m - 1) + offset;
    const y = Math.floor(idx / 12);
    const m = (idx % 12) + 1;
    const ni = idx + 1;
    return [localMidnight(y, m, 1, tz), localMidnight(Math.floor(ni / 12), (ni % 12) + 1, 1, tz)];
  }
  const y = p.y + offset;
  return [localMidnight(y, 1, 1, tz), localMidnight(y + 1, 1, 1, tz)];
}

export function rangeLabel(unit: Unit, from: number, to: number, tz: string): string {
  const f = (ms: number, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: tz, ...o }).format(ms);
  if (unit === 'day') return f(from, { weekday: 'long', month: 'short', day: 'numeric' });
  if (unit === 'week') return `${f(from, { month: 'short', day: 'numeric' })} – ${f(to - 1, { month: 'short', day: 'numeric', year: 'numeric' })}`;
  if (unit === 'month') return f(from, { month: 'long', year: 'numeric' });
  if (unit === 'year') return f(from, { year: 'numeric' });
  return 'All time';
}

/** Daily (week/month) or monthly (year/lifetime) series for a bar chart. */
export function series(ss: S[], unit: Unit, from: number, to: number, tz: string): { label: string; key: string; sessions: number; minutes: number }[] {
  const days = byDay(ss);
  if (unit === 'week' || unit === 'month') {
    const out = [];
    let k = dayKey(from, tz);
    const end = dayKey(to - 1, tz);
    while (k <= end) {
      const a = days.get(k);
      const [, m, d] = k.split('-').map(Number);
      out.push({
        key: k,
        label: unit === 'week' ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][keyWeekday(k)] : String(d),
        sessions: a?.sessions ?? 0,
        minutes: a?.minutes ?? 0,
      });
      void m;
      k = addDays(k, 1);
    }
    return out;
  }
  const months = new Map<string, { sessions: number; minutes: number }>();
  for (const [k, a] of days) {
    const mk = k.slice(0, 7);
    const v = months.get(mk) ?? { sessions: 0, minutes: 0 };
    v.sessions += a.sessions;
    v.minutes += a.minutes;
    months.set(mk, v);
  }
  let startKey = dayKey(from, tz).slice(0, 7);
  const endKey = dayKey(Math.min(to - 1, Date.now()), tz).slice(0, 7);
  if (unit === 'lifetime') {
    const first = [...months.keys()].sort()[0];
    if (first) startKey = first;
  }
  const out = [];
  let [y, m] = startKey.split('-').map(Number);
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  for (;;) {
    const mk = `${y}-${String(m).padStart(2, '0')}`;
    if (mk > endKey && unit === 'lifetime') break;
    if (unit === 'year' && y !== Number(startKey.slice(0, 4))) break;
    const v = months.get(mk);
    out.push({ key: mk, label: unit === 'lifetime' ? `${names[m - 1]} ${String(y).slice(2)}` : names[m - 1], sessions: v?.sessions ?? 0, minutes: v?.minutes ?? 0 });
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

export interface HeatCell {
  key: string;
  sessions: number;
  minutes: number;
  future: boolean;
}

/** 53 weeks × 7 days ending this week; columns = weeks. */
export function heatmap(ss: S[], st: Settings, now = Date.now()): { weeks: HeatCell[][]; months: { col: number; label: string }[] } {
  const days = byDay(ss);
  const today = dayKey(now, st.tz);
  const thisWeek = addDays(today, -((keyWeekday(today) - st.weekStart + 7) % 7));
  const first = addDays(thisWeek, -52 * 7);
  const weeks: HeatCell[][] = [];
  const months: { col: number; label: string }[] = [];
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let lastMonth = '';
  for (let w = 0; w < 53; w++) {
    const col: HeatCell[] = [];
    for (let d = 0; d < 7; d++) {
      const k = addDays(first, w * 7 + d);
      const a = days.get(k);
      col.push({ key: k, sessions: a?.sessions ?? 0, minutes: a?.minutes ?? 0, future: k > today });
    }
    const mk = col[0].key.slice(0, 7);
    if (mk !== lastMonth) {
      const [y, m] = mk.split('-').map(Number);
      if (w > 0 || col[0].key.endsWith('-01')) months.push({ col: w, label: `${names[m - 1]} ${String(y).slice(2)}` });
      lastMonth = mk;
    }
    weeks.push(col);
  }
  return { weeks, months };
}

export interface GoalInfo {
  current: number;
  target: number;
  deadline: number;
  daysLeft: number;
  perDayNeeded: number;
  pace30: number; // completed/day over the last 30 days
  projectedAtDeadline: number;
  projectedFinish: number | null; // ms
  todaySessions: number;
  todayMinutes: number;
  weekSessions: number;
  weekNeeded: number;
  nextMilestone: number;
  cumulative: { t: number; v: number }[]; // weekly points
}

export function goal(ss: S[], st: Settings & { goalTarget: number; goalDate: string }, lifetime: number, now = Date.now()): GoalInfo {
  const [gy, gm, gd] = st.goalDate.split('-').map(Number);
  const deadline = localMidnight(gy, gm, gd, st.tz) + DAY;
  const todayStart = startOfWeek(now, st.tz, st.weekStart);
  void todayStart;
  const today = dayKey(now, st.tz);
  const days = byDay(ss);
  const daysLeft = Math.max(1, Math.ceil((deadline - now) / DAY));
  const remaining = Math.max(0, st.goalTarget - lifetime);
  const last30 = ss.filter((s) => s.completed && s.start > now - 30 * DAY && s.start <= now).length;
  const pace30 = last30 / 30;
  const projectedAtDeadline = Math.round(lifetime + pace30 * ((deadline - now) / DAY));
  const projectedFinish = pace30 > 0 ? now + (remaining / pace30) * DAY : null;
  const td = days.get(today);
  const weekFrom = startOfWeek(now, st.tz, st.weekStart);
  const weekSessions = ss.filter((s) => s.completed && s.start >= weekFrom && s.start <= now).length;
  const perDayNeeded = remaining / daysLeft;
  // cumulative completed, offset so it ends at the lifetime count (lifetime may include sessions before the API history)
  const done = ss.filter((s) => s.completed && s.start <= now).sort((a, b) => a.start - b.start);
  const offset = lifetime - done.length;
  const cumulative: { t: number; v: number }[] = [];
  let i = 0;
  if (done.length) {
    let t = startOfMonth(done[0].start, st.tz);
    while (t < now) {
      while (i < done.length && done[i].start < t) i++;
      cumulative.push({ t, v: i + offset });
      t += 7 * DAY;
    }
    cumulative.push({ t: now, v: lifetime });
  }
  const step = lifetime < 1000 ? 100 : 250;
  return {
    current: lifetime,
    target: st.goalTarget,
    deadline,
    daysLeft,
    perDayNeeded,
    pace30,
    projectedAtDeadline,
    projectedFinish,
    todaySessions: td?.sessions ?? 0,
    todayMinutes: td?.minutes ?? 0,
    weekSessions,
    weekNeeded: Math.ceil(perDayNeeded * 7),
    nextMilestone: Math.min(st.goalTarget, (Math.floor(lifetime / step) + 1) * step),
    cumulative,
  };
}

export function fmtHours(min: number): string {
  return (min / 60).toFixed(1);
}
