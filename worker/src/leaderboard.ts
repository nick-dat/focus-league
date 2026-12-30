// Ranks a list of people by public session counts. Everyone is measured the same way: the difference between
// snapshots of their public lifetime count. Days, weeks and months start at each person's OWN midnight, so nobody's
// evening sessions land on the next day because somebody else's day is already over.
// Ranks are unique; people with 0 in the period are not ranked.
import type { BoardResponse, BoardRow, Period, TieReason } from '../../shared/types';
import { DAY, dayKey, spanKey, spanStart } from '../../shared/time';
import type { Env } from './env';
import { getMeta } from './env';

interface Raw {
  id: string;
  name: string;
  tz: string;
  total: number | null;
  status: string;
  changed_at: number;
  first_ts: number | null;
  first_total: number | null;
  b_today: number | null;
  b_week: number | null;
  b_month: number | null;
  prev_total: number | null;
}

const base = (col: string, at: string) =>
  `(SELECT s.total FROM snapshots s WHERE s.person_id = p.id AND s.ts <= ${at} ORDER BY s.ts DESC LIMIT 1) AS ${col}`;

// ?1 ids json, ?2 [[tz, effective start of today, week, month], …], ?3 now-24h
const SQL = `
  WITH z AS (SELECT json_extract(value, '$[0]') AS tz, json_extract(value, '$[1]') AS d, json_extract(value, '$[2]') AS w,
                    json_extract(value, '$[3]') AS m FROM json_each(?2))
  SELECT p.id, p.name, z.tz, p.total, p.status, p.changed_at,
    p.first_snap AS first_ts,
    (SELECT s.total FROM snapshots s WHERE s.person_id = p.id AND s.ts >= p.first_snap ORDER BY s.ts ASC LIMIT 1) AS first_total,
    ${base('b_today', 'z.d')}, ${base('b_week', 'z.w')}, ${base('b_month', 'z.m')}, ${base('prev_total', '?3')}
  FROM people p JOIN z ON z.tz = COALESCE(p.tz, 'UTC') WHERE p.id IN (SELECT value FROM json_each(?1)) AND p.id NOT IN (SELECT person_id FROM hidden)`;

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

// Per-isolate cache: counts change at most once per sweep, and many viewers share a league.
const cache = new Map<string, { at: number; value: BoardResponse }>();
const TTL = 50 * 1000;

/** A fresh cached board, or null. Lets the API answer repeat requests without touching the database. */
export function peekBoard(cacheKey: string): BoardResponse | null {
  const hit = cache.get(cacheKey);
  return hit && Date.now() - hit.at < TTL ? hit.value : null;
}

export async function getBoard(env: Env, q: BoardQuery, cacheKey: string): Promise<BoardResponse> {
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < TTL) return hit.value;
  const value = await computeBoard(env, q);
  cache.delete(cacheKey);
  if (cache.size >= 300) cache.delete(cache.keys().next().value!);
  cache.set(cacheKey, { at: Date.now(), value });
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
  const starts = { today: at('day'), week: at('week'), month: at('month'), all: 0 };
  const quarter = 15 * 60 * 1000; // every zone's midnight falls on a quarter hour
  startsCache.set(k, { until: (Math.floor(now / quarter) + 1) * quarter, starts });
  return starts;
}

async function computeBoard(env: Env, q: BoardQuery): Promise<BoardResponse> {
  const now = Date.now();
  const ids = JSON.stringify(q.ids);
  // Counting can only start once tracking started. Until a whole period has been tracked, everyone is counted
  // from the moment tracking began, so the race is fair.
  const t = await env.DB.prepare(`SELECT MIN(first_snap) AS t FROM people WHERE id IN (SELECT value FROM json_each(?))`)
    .bind(ids)
    .first<{ t: number | null }>();
  const tracked = t?.t ?? now;
  const zones = (
    await env.DB.prepare(`SELECT DISTINCT COALESCE(tz, 'UTC') AS tz FROM people WHERE id IN (SELECT value FROM json_each(?))`).bind(ids).all<{ tz: string }>()
  ).results.map((r) => r.tz);
  const eff = (tz: string, p: Period) => (p === 'all' ? 0 : Math.max(startsIn(tz, q.weekStart, now)[p], tracked - 1));
  const spans = JSON.stringify(zones.map((z) => [z, eff(z, 'today'), eff(z, 'week'), eff(z, 'month')]));

  const raws = (await env.DB.prepare(SQL).bind(ids, spans, now - DAY).all<Raw>()).results;
  const known = raws.filter((r) => r.status === 'ok' && r.total != null);

  // Base for a period = last count at/before its (effective) start; someone tracked later starts from their first count.
  const since = (r: Raw, b: number | null) => {
    const from = b ?? r.first_total;
    return r.total == null || from == null ? null : Math.max(0, r.total - from);
  };
  const per = known.map((r) => ({
    r,
    v: { today: since(r, r.b_today), week: since(r, r.b_week), month: since(r, r.b_month), all: r.total ?? 0 } as Record<Period, number | null>,
  }));
  const val = (x: (typeof per)[number], p: Period) => x.v[p] ?? 0;
  const longerOf: Record<Period, Period | null> = { today: 'week', week: 'month', month: 'all', all: null };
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
        const b = q.period === 'all' ? 0 : q.period === 'week' ? x.r.b_week : q.period === 'month' ? x.r.b_month : x.r.b_today;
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
      counts: { today: x.v.today, week: x.v.week, month: x.v.month, all: x.v.all ?? 0 },
    };
  });
  rows.sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9) || b.value - a.value || a.name.localeCompare(b.name));

  // Still being added: ids not looked up yet (removed people and unknown ids don't count).
  const waiting = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM json_each(?1) j LEFT JOIN people p ON p.id = j.value
     WHERE (p.id IS NULL OR p.status = 'new') AND j.value NOT IN (SELECT person_id FROM hidden)`,
  )
    .bind(ids)
    .first<{ n: number }>();
  const sweep = await getMeta(env, 'last_sweep');
  return {
    period: q.period,
    periodStart: pStart,
    trackingSince: q.period !== 'all' && zones.some((z) => tracked - 1 > startsIn(z, q.weekStart, now)[q.period]) ? tracked : null,
    rows,
    checkedAt: sweep ? Number(sweep) : null,
    pending: waiting?.n ?? 0,
  };
}
