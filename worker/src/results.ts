// Records the final standings of shared leagues (the public league and invite-link leagues) after each day,
// week and month ends, so people can look back at titles and podiums. Uses public counts only.
import { startOfDay, startOfMonth, startOfWeek, dayKey } from '../../shared/time';
import { Env, MIN, getMeta, setMeta } from './env';
import { rankEntries } from './leaderboard';

type P = 'day' | 'week' | 'month';
const PERIODS: P[] = ['day', 'week', 'month'];

const startOf = (p: P, t: number, tz: string, ws: number) =>
  p === 'day' ? startOfDay(t, tz) : p === 'week' ? startOfWeek(t, tz, ws) : startOfMonth(t, tz);

interface Row {
  id: string;
  first_snap: number | null;
  first_total: number | null;
  base: number | null;
  end_total: number | null;
  reached: number | null;
}

// ?1 ids, ?2 effective start, ?3 end (exclusive)
const SQL = `
  SELECT p.id, p.first_snap,
    (SELECT s.total FROM snapshots s WHERE s.person_id = p.id AND s.ts >= p.first_snap ORDER BY s.ts ASC LIMIT 1) AS first_total,
    (SELECT s.total FROM snapshots s WHERE s.person_id = p.id AND s.ts <= ?2 ORDER BY s.ts DESC LIMIT 1) AS base,
    (SELECT s.total FROM snapshots s WHERE s.person_id = p.id AND s.ts < ?3 ORDER BY s.ts DESC LIMIT 1) AS end_total,
    (SELECT s.ts FROM snapshots s WHERE s.person_id = p.id AND s.ts < ?3 ORDER BY s.ts DESC LIMIT 1) AS reached
  FROM people p WHERE p.id IN (SELECT value FROM json_each(?1)) AND p.status = 'ok' AND p.id NOT IN (SELECT person_id FROM hidden)`;

export async function recordResults(env: Env, now: number, maxJobs = 6): Promise<void> {
  const leagues = (
    await env.DB.prepare(
      `SELECT code_hash, ids, tz, week_start FROM invites WHERE is_public = 1 OR last_used > ? ORDER BY is_public DESC, last_used DESC LIMIT 30`,
    )
      .bind(now - 14 * 1440 * MIN)
      .all<{ code_hash: string; ids: string; tz: string; week_start: number }>()
  ).results;
  let jobs = 0;
  for (const L of leagues) {
    for (const p of PERIODS) {
      if (jobs >= maxJobs) return;
      const end = startOf(p, now, L.tz, L.week_start); // the current period's start = the finished one's end
      const start = startOf(p, end - 1, L.tz, L.week_start);
      const pkey = p === 'month' ? dayKey(start, L.tz).slice(0, 7) : dayKey(start, L.tz);
      const mk = `res|${L.code_hash.slice(0, 16)}|${p}`;
      if ((await getMeta(env, mk)) === pkey) continue;
      jobs++;
      const t = await env.DB.prepare(`SELECT MIN(first_snap) AS t FROM people WHERE id IN (SELECT value FROM json_each(?))`)
        .bind(L.ids)
        .first<{ t: number | null }>();
      const tracked = t?.t ?? now;
      if (tracked >= end) {
        await setMeta(env, mk, pkey).run(); // tracking began after this period ended: nothing to record
        continue;
      }
      const eff = Math.max(start, tracked - 1);
      const rows = (await env.DB.prepare(SQL).bind(L.ids, eff, end).all<Row>()).results;
      const entries = rows
        .filter((r) => r.end_total != null && r.first_snap != null && r.first_snap < end)
        .map((r) => ({ id: r.id, v: Math.max(0, r.end_total! - (r.base ?? r.first_total ?? r.end_total!)), reached: r.reached, longer: 0 }));
      const ranks = rankEntries(entries, `${p}|${pkey}`);
      const out = entries.filter((e) => ranks.has(e.id)).map((e) => [e.id, ranks.get(e.id)!.rank, e.v]);
      await env.DB.batch([
        env.DB.prepare(
          `INSERT OR REPLACE INTO results (league, period, pkey, person_id, place, value, field)
           SELECT ?1, ?2, ?3, json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]'), ?4 FROM json_each(?5)`,
        ).bind(L.code_hash, p, pkey, out.length, JSON.stringify(out)),
        setMeta(env, mk, pkey),
      ]);
    }
  }
}
