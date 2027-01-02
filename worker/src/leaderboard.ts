// Ranks a list of people by public session counts. Everyone is measured the same way: the difference between
// snapshots of their public lifetime count. Days, weeks and months start at each person's OWN midnight, so nobody's
// evening sessions land on the next day because somebody else's day is already over.
// Ranks are unique; people with 0 in the period are not ranked.
import type { BoardResponse, BoardRow, Period, TieReason } from '../../shared/types';
import { DAY, dayKey, spanKey, spanStart } from '../../shared/time';
import type { Env } from './env';
import { Person, Table, currentTable, findPeople } from './table';

/** Small stable string hash (FNV-1a) used as the daily "coin flip". */
function coin(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

const BUCKET = 5 * 60 * 1000; // "who got there first" is only as precise as one refresh sweep

export interface Entry {
  id: string;
  v: number;
  reached: number | null; // when the count last went up (in a period: time since the person's own period began)
  longer: number; // count in the next-larger period
}

/** Unique ranks: count, then who got there first, then more in the longer period, then a daily coin flip. */
export function rankEntries(list: Entry[], salt: string): Map<string, { rank: number; tie: TieReason | null }> {
  const ranked = list.filter((e) => e.v > 0);
  const bucket = (e: Entry) => (e.reached == null ? Number.MAX_SAFE_INTEGER : Math.floor(e.reached / BUCKET));
  ranked.sort(
    (a, b) => b.v - a.v || bucket(a) - bucket(b) || b.longer - a.longer || coin(a.id + salt) - coin(b.id + salt) || (a.id < b.id ? -1 : 1),
  );
  const out = new Map<string, { rank: number; tie: TieReason | null }>();
  ranked.forEach((e, i) => {
    const up = ranked[i - 1];
    let tie: TieReason | null = null;
    if (up && up.v === e.v) tie = bucket(up) !== bucket(e) ? 'first' : up.longer !== e.longer ? 'longer' : 'coin';
    out.set(e.id, { rank: i + 1, tie });
  });
  return out;
}

export interface BoardQuery {
  ids: string[];
  weekStart: number;
  period: Period;
}

// Per-isolate cache: many viewers share a league, and nothing changes until the cron makes a new copy.
const cache = new Map<string, { until: number; t: Table; value: BoardResponse }>();

/** Ranks a list of people. Reads the prepared copy only; the database is asked just for people who aren't in it. */
export async function getBoard(env: Env, q: BoardQuery, cacheKey: string): Promise<BoardResponse> {
  const t = await currentTable(env);
  const now = Date.now();
  const hit = cache.get(cacheKey);
  if (hit && hit.t === t && now < hit.until) return hit.value;
  const { people, pending } = await findPeople(env, t, q.ids);
  const value = { ...rankBoard(people, q, now), checkedAt: t.sweep, pending };
  cache.delete(cacheKey);
  if (cache.size >= 300) cache.delete(cache.keys().next().value!);
  cache.set(cacheKey, { until: (Math.floor(now / 60000) + 1) * 60000, t, value }); // never across a midnight
  return value;
}

type Starts = Record<Period, number>;
// Finding midnights is the slow part, so each zone's are kept until its next midnight (at most an hour, for clock changes).
const startsCache = new Map<string, { until: number; starts: Starts }>();
function startsIn(tz: string, weekStart: number, now: number): Starts {
  const k = `${tz}|${weekStart}`;
  const hit = startsCache.get(k);
  if (hit && now < hit.until) return hit.starts;
  const at = (span: 'day' | 'week' | 'month') => spanStart(spanKey(span, now, tz, weekStart), tz);
  const starts = { today: at('day'), week: at('week'), month: at('month'), year: spanStart(`${dayKey(now, tz).slice(0, 4)}-01-01`, tz), all: 0 };
  const quarter = 15 * 60 * 1000; // every zone's midnight falls on a quarter hour
  startsCache.set(k, { until: (Math.floor(now / quarter) + 1) * quarter, starts });
  return starts;
}

/** The last count at or before a moment, or null. */
function countAt(s: number[], at: number): number | null {
  for (let i = s.length - 2; i >= 0; i -= 2) if (s[i] <= at) return s[i + 1];
  return null;
}

export function rankBoard(people: Map<string, Person>, q: BoardQuery, now: number): Omit<BoardResponse, 'checkedAt' | 'pending'> {
  // Counting can only start once tracking started. Until a whole period has been tracked, everyone is counted
  // from the moment tracking began, so the race is fair.
  let tracked = now;
  for (const p of people.values()) if (p.f != null && p.f < tracked) tracked = p.f;
  const zones = [...new Set([...people.values()].map((p) => p.z ?? 'UTC'))];
  const eff = (tz: string, p: Period) => (p === 'all' ? 0 : Math.max(startsIn(tz, q.weekStart, now)[p], tracked - 1));
  const known = [...people].map(([id, p]) => {
    const tz = p.z ?? 'UTC';
    return {
      id,
      name: p.n,
      tz,
      total: p.c,
      changed_at: p.g,
      first_ts: p.f,
      first_total: p.s.length ? p.s[1] : null,
      b_today: countAt(p.s, eff(tz, 'today')),
      b_week: countAt(p.s, eff(tz, 'week')),
      b_month: countAt(p.s, eff(tz, 'month')),
      b_year: countAt(p.s, eff(tz, 'year')),
      prev_total: countAt(p.s, now - DAY),
    };
  });
  type Raw = (typeof known)[number];

  // Base for a period = last count at/before its (effective) start; someone tracked later starts from their first count.
  const since = (r: Raw, b: number | null) => {
    const from = b ?? r.first_total;
    return from == null ? null : Math.max(0, r.total - from);
  };
  const per = known.map((r) => ({
    r,
    v: { today: since(r, r.b_today), week: since(r, r.b_week), month: since(r, r.b_month), year: since(r, r.b_year), all: r.total } as Record<Period, number | null>,
  }));
  const val = (x: (typeof per)[number], p: Period) => x.v[p] ?? 0;
  const longerOf: Record<Period, Period | null> = { today: 'week', week: 'month', month: 'year', year: 'all', all: null };
  const salt = `${q.period}|${dayKey(now, 'UTC')}`;
  const ranks = rankEntries(
    per.map((x) => ({
      id: x.r.id,
      v: val(x, q.period),
      // From each person's own midnight, or zones further east would win every tie.
      reached: x.r.changed_at ? x.r.changed_at - eff(x.r.tz, q.period) : null,
      longer: longerOf[q.period] ? val(x, longerOf[q.period]!) : 0,
    })),
    salt,
  );

  // Place 24 hours ago (for ▲▼). Someone whose period began less than a day ago had nothing in it then: no place.
  const pStart = zones.length ? Math.min(...zones.map((z) => eff(z, q.period))) : 0;
  let prevRanks: Map<string, { rank: number }> | null = null;
  if (q.period === 'all' || now - DAY >= pStart) {
    prevRanks = rankEntries(
      per.map((x) => {
        const b = q.period === 'all' ? 0 : q.period === 'week' ? x.r.b_week : q.period === 'month' ? x.r.b_month : q.period === 'year' ? x.r.b_year : x.r.b_today;
        const pt = x.r.prev_total;
        return { id: x.r.id, v: pt == null || b == null ? 0 : Math.max(0, pt - b), reached: null, longer: 0 };
      }),
      salt + '|prev',
    );
  }

  const rows: BoardRow[] = per.map((x) => {
    const rk = ranks.get(x.r.id);
    return {
      id: x.r.id,
      name: x.r.name || '…',
      value: val(x, q.period),
      rank: rk?.rank ?? null,
      prevRank: rk ? prevRanks?.get(x.r.id)?.rank ?? null : null,
      today: x.v.today,
      partial: q.period !== 'all' && (x.r.first_ts ?? now) > eff(x.r.tz, q.period) + 1,
      tie: rk?.tie ?? null,
      counts: { today: x.v.today, week: x.v.week, month: x.v.month, year: x.v.year, all: x.v.all ?? 0 },
    };
  });
  rows.sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9) || b.value - a.value || a.name.localeCompare(b.name));

  return {
    period: q.period,
    periodStart: pStart,
    trackingSince: q.period !== 'all' && zones.some((z) => tracked - 1 > startsIn(z, q.weekStart, now)[q.period]) ? tracked : null,
    rows,
  };
}
