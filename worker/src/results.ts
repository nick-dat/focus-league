// Records the final standings of shared leagues (the public league and invite-link leagues) after each day,
// week and month ends, so people can look back at titles and podiums. Uses public counts only.
// Everyone's period runs from their own midnight to their own midnight, so it is recorded once it has ended for everyone.
import { Span, shiftSpan, spanKey, spanStart } from '../../shared/time';
import { Env, MIN, getMeta, setMeta } from './env';
import { rankEntries } from './leaderboard';

const PERIODS: Span[] = ['day', 'week', 'month'];

interface Row {
  id: string;
  start: number;
  end: number;
  first_snap: number | null;
  first_total: number | null;
  base: number | null;
  end_total: number | null;
  reached: number | null;
}

// ?1 [[id, effective start, end (exclusive)], …]: one lookup per person. (Joining people to a list of zones compared
// everyone with every zone, which used up the database's daily allowance.)
const SQL = `
  WITH z AS (SELECT json_extract(value, '$[0]') AS id, json_extract(value, '$[1]') AS a, json_extract(value, '$[2]') AS b FROM json_each(?1))
  SELECT p.id, z.a AS start, z.b AS end, p.first_snap,
    (SELECT s.total FROM snapshots s WHERE s.person_id = p.id AND s.ts >= p.first_snap ORDER BY s.ts ASC LIMIT 1) AS first_total,
    (SELECT s.total FROM snapshots s WHERE s.person_id = p.id AND s.ts <= z.a ORDER BY s.ts DESC LIMIT 1) AS base,
    (SELECT s.total FROM snapshots s WHERE s.person_id = p.id AND s.ts < z.b ORDER BY s.ts DESC LIMIT 1) AS end_total,
    (SELECT s.ts FROM snapshots s WHERE s.person_id = p.id AND s.ts < z.b ORDER BY s.ts DESC LIMIT 1) AS reached
  FROM z CROSS JOIN people p ON p.id = z.id WHERE p.status = 'ok' AND p.id NOT IN (SELECT person_id FROM hidden)`;

/** Returns how many periods were dealt with. */
export async function recordResults(env: Env, now: number, maxJobs = 6): Promise<number> {
  const leagues = (
    await env.DB.prepare(
      `SELECT code_hash, ids, week_start FROM invites WHERE is_public = 1 OR last_used > ? ORDER BY is_public DESC, last_used DESC LIMIT 30`,
    )
      .bind(now - 14 * 1440 * MIN)
      .all<{ code_hash: string; ids: string; week_start: number }>()
  ).results;
  let jobs = 0;
  for (const L of leagues) {
    const members = (
      await env.DB.prepare(`SELECT p.id, COALESCE(p.tz, 'UTC') AS tz FROM json_each(?1) j CROSS JOIN people p ON p.id = j.value WHERE p.status = 'ok'`)
        .bind(L.ids)
        .all<{ id: string; tz: string }>()
    ).results;
    const zones = [...new Set(members.map((m) => m.tz))];
    if (!zones.length) continue;
    for (const p of PERIODS) {
      if (jobs >= maxJobs) return jobs;
      // The last period that is over in every member's zone: the one before the earliest "current" one.
      const pkey = shiftSpan(p, zones.map((z) => spanKey(p, now, z, L.week_start)).sort()[0], -1);
      const mk = `res|${L.code_hash.slice(0, 16)}|${p}`;
      if (((await getMeta(env, mk)) ?? '') >= pkey) continue; // never redo one: a new member further west can move pkey back
      jobs++;
      const t = await env.DB.prepare(`SELECT MIN(first_snap) AS t FROM people WHERE id IN (SELECT value FROM json_each(?))`)
        .bind(L.ids)
        .first<{ t: number | null }>();
      const tracked = t?.t ?? now;
      const next = shiftSpan(p, pkey, 1);
      const spans = zones.map((z) => [z, Math.max(spanStart(pkey, z), tracked - 1), spanStart(next, z)] as const);
      if (spans.every(([, , end]) => tracked >= end)) {
        await setMeta(env, mk, pkey).run(); // tracking began after this period ended: nothing to record
        continue;
      }
      const spanOf = new Map(spans.map(([z, a, b]) => [z, [a, b]]));
      const rows = (await env.DB.prepare(SQL).bind(JSON.stringify(members.map((m) => [m.id, ...spanOf.get(m.tz)!]))).all<Row>()).results;
      const entries = rows
        .filter((r) => r.end_total != null && r.first_snap != null && r.first_snap < r.end)
        .map((r) => ({ id: r.id, v: Math.max(0, r.end_total! - (r.base ?? r.first_total ?? r.end_total!)), reached: r.reached == null ? null : r.reached - r.start, longer: 0 }));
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
  return jobs;
}
