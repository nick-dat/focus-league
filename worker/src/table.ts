// The ready-made table. Every board is computed from ONE prepared copy of the public counts, kept in Workers KV by
// the cron. Opening a table therefore reads nothing from the database, however many people look, and keeps working
// while the database is unavailable (for example when its daily allowance is used up).
// It holds only what the database holds about people on tables (see the privacy policy), never who viewed which list.
import type { LeagueInfo } from '../../shared/types';
import { DAY, newYearWindow } from '../../shared/time';
import { crossed } from '../../shared/achievements';
import { Env, MIN, getMeta } from './env';

export interface Person {
  n: string; // name
  z: string | null; // time zone
  c: number; // lifetime count
  g: number; // when it last changed
  f: number | null; // when tracking began
  s: number[]; // snapshots, oldest first: ts, total, ts, total, …
}

/** A change seen on Focusmate: [id, when, total, name, time zone]. */
export type Change = [string, number, number, string, string | null];

export interface Table {
  v: 1;
  at: number; // changes saved in the database up to here are included
  sweep: number | null; // last time everyone on the main table was checked
  main: LeagueInfo | null;
  mainLink?: string | null; // one-way hash of the main table's invite code, so its link opens without the database
  people: Record<string, Person>;
  unsaved: Change[]; // seen while the database was unavailable, still to be written to it
  db: boolean; // did the database work on the last run?
  writes: [string, number]; // UTC day, and how often this copy was written that day
}

const KEY = 'table';
const MAX_PEOPLE = 600; // the main table, then whoever was viewed most recently. Others are read from the database.
const KEEP = 33 * DAY; // the longest month, in any time zone
const MAX_CHANGE_WRITES = 600; // KV's free plan allows 1,000 writes a day; finished sweeps take at most 288 more

/** Give up on something that hangs, so a visitor gets the next best answer instead of waiting. */
function within<T>(ms: number, p: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error('timed out')), ms)));
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

// ---------- reading people from the database ----------

function trim(p: Person, now: number) {
  const s = p.s;
  const cut = now - KEEP;
  if (!(s.length > 2 && s[2] < cut)) return;
  const [nyFrom, nyTo] = newYearWindow(now);
  // The last count before the cut stays (periods start from it), and so do those this year's total starts from.
  const out: number[] = [];
  for (let i = 0; i < s.length; i += 2) {
    const last = (at: number) => s[i] < at && !(s[i + 2] < at);
    if (s[i] >= cut || last(cut) || last(nyFrom) || (s[i] >= nyFrom && s[i] <= nyTo)) out.push(s[i], s[i + 1]);
  }
  p.s = out;
}

/** Load people with their recent counts from the database. */
export async function loadPeople(env: Env, ids: string[], now: number): Promise<Record<string, Person>> {
  const rows = (
    await env.DB.prepare(
      `SELECT p.id, p.name, p.total, p.tz, p.changed_at, p.first_snap,
         (SELECT group_concat(x.ts || ',' || x.total) FROM (SELECT s.ts, s.total FROM snapshots s WHERE s.person_id = p.id ORDER BY s.ts) x) AS s
       FROM json_each(?1) j CROSS JOIN people p ON p.id = j.value
       WHERE p.status = 'ok' AND p.total IS NOT NULL AND p.id NOT IN (SELECT person_id FROM hidden)`,
    )
      .bind(JSON.stringify(ids))
      .all<{ id: string; name: string; total: number; tz: string | null; changed_at: number; first_snap: number | null; s: string | null }>()
  ).results;
  const out: Record<string, Person> = Object.create(null);
  for (const r of rows) {
    const p: Person = { n: r.name, z: r.tz, c: r.total, g: r.changed_at, f: r.first_snap, s: r.s ? r.s.split(',').map(Number) : [] };
    trim(p, now);
    out[r.id] = p;
  }
  return out;
}

export async function loadMain(env: Env): Promise<Pick<Table, 'main' | 'mainLink'>> {
  const row = await env.DB.prepare('SELECT code_hash, owner_id, owner_name, ids FROM invites WHERE is_public = 1 LIMIT 1').first<{
    code_hash: string;
    owner_id: string;
    owner_name: string;
    ids: string;
  }>();
  if (!row) return { main: null, mainLink: null };
  // People removed at their request are left out entirely.
  const hidden = new Set((await env.DB.prepare('SELECT person_id AS id FROM hidden').all<{ id: string }>()).results.map((r) => r.id));
  return {
    main: { ownerId: row.owner_id, ownerName: row.owner_name, ids: (JSON.parse(row.ids) as string[]).filter((x) => !hidden.has(x)) },
    mainLink: row.code_hash,
  };
}

/** Build the whole copy from the database. */
export async function buildTable(env: Env, now: number, old: Table | null = null): Promise<Table> {
  const { main, mainLink } = await loadMain(env);
  const recent = (
    await env.DB.prepare(`SELECT id FROM people WHERE status = 'ok' ORDER BY last_requested DESC LIMIT ?`).bind(MAX_PEOPLE).all<{ id: string }>()
  ).results.map((r) => r.id);
  const ids = [...new Set([...(main?.ids ?? []), ...recent])].slice(0, MAX_PEOPLE);
  const sweep = await getMeta(env, 'last_sweep');
  return {
    v: 1,
    at: now,
    sweep: Math.max(Number(sweep) || 0, old?.sweep ?? 0) || null,
    main,
    mainLink,
    people: await loadPeople(env, ids, now),
    unsaved: old?.unsaved ?? [],
    db: true,
    writes: old?.writes ?? ['', 0],
  };
}

/** Bring the copy up to date with what changed in the database since it was made. */
export async function catchUp(env: Env, t: Table, now: number) {
  const rows = (
    await env.DB.prepare(`SELECT id, status FROM people WHERE checked_at >= ?`)
      .bind(t.at - 5 * MIN) // overlaps a little, in case the previous run finished late
      .all<{ id: string; status: string }>()
  ).results;
  const main = new Set(t.main?.ids);
  const size = Object.keys(t.people).length;
  const want = rows.filter((r) => r.status === 'ok' && (t.people[r.id] || main.has(r.id) || size < MAX_PEOPLE)).map((r) => r.id);
  for (const r of rows) if (r.status !== 'ok') delete t.people[r.id];
  if (want.length) Object.assign(t.people, await loadPeople(env, want, now));
  // Removed people never come back, even if this run started from a copy made just before the removal.
  const hidden = new Set((await env.DB.prepare('SELECT person_id AS id FROM hidden').all<{ id: string }>()).results.map((r) => r.id));
  for (const id of hidden) delete t.people[id];
  if (t.main) t.main.ids = t.main.ids.filter((id) => !hidden.has(id));
  t.at = now;
}

// ---------- changes the database couldn't take ----------

/** Put a change into the copy. Returns false if the copy already has it. */
export function applyChange(t: Table, [id, ts, total, name, tz]: Change): boolean {
  const p = t.people[id];
  if (!p || (p.c === total && p.n === name && p.z === tz)) return false;
  if (p.c !== total) {
    p.s.push(ts, total);
    p.g = ts;
    p.f ??= ts;
    p.c = total;
  }
  p.n = name;
  p.z = tz;
  trim(p, ts);
  return true;
}

/** Everything the database stores about one change of a person's count, name or time zone. Safe to repeat. */
export function changeStatements(env: Env, [id, ts, total, name, tz]: Change, before: number | null): D1PreparedStatement[] {
  const moved = before !== total;
  const out = [
    env.DB.prepare(
      `UPDATE people SET name = ?1, total = ?2, checked_at = ?3, status = 'ok', changed_at = CASE WHEN ?4 THEN ?3 ELSE changed_at END,
              first_snap = CASE WHEN ?4 THEN COALESCE(first_snap, ?3) ELSE first_snap END, tz = ?6
       WHERE id = ?5 AND checked_at <= ?3`,
    ).bind(name, total, ts, moved ? 1 : 0, id, tz),
  ];
  if (moved)
    out.push(
      env.DB.prepare('INSERT OR REPLACE INTO snapshots (person_id, ts, total) SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM people WHERE id = ?1)').bind(id, ts, total),
    );
  // Milestones crossed since the last check (only when we saw the count before, so the date is real).
  if (moved && before != null)
    for (const m of crossed(before, total))
      out.push(env.DB.prepare('INSERT OR IGNORE INTO milestones (person_id, n, ts) SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM people WHERE id = ?1)').bind(id, m, ts));
  return out;
}

/** Write the waiting changes to the database, with the times they were really seen. Throws while the database is unavailable. */
export async function saveUnsaved(env: Env, t: Table): Promise<boolean> {
  if (!t.unsaved.length) {
    await getMeta(env, 'owner_id'); // is the database there at all?
    return false;
  }
  const ids = [...new Set(t.unsaved.map((c) => c[0]))];
  const before = new Map(
    (
      await env.DB.prepare('SELECT p.id, p.total FROM json_each(?) j CROSS JOIN people p ON p.id = j.value').bind(JSON.stringify(ids)).all<{ id: string; total: number | null }>()
    ).results.map((r) => [r.id, r.total]),
  );
  const todo = t.unsaved.slice(0, 200);
  const stmts: D1PreparedStatement[] = [];
  for (const c of todo) {
    stmts.push(...changeStatements(env, c, before.get(c[0]) ?? null));
    before.set(c[0], c[2]);
  }
  await env.DB.batch(stmts);
  t.unsaved = t.unsaved.slice(todo.length);
  return true;
}

// ---------- the copy in KV ----------

let mem: { until: number; t: Table } | null = null;
const FRESH = 30 * 1000;

export async function readTable(env: Env): Promise<Table | null> {
  const t = await env.TABLE.get<Table>(KEY, { type: 'json', cacheTtl: 30 });
  if (!t || t.v !== 1 || !t.people) return null;
  Object.setPrototypeOf(t.people, null); // ids come from visitors: "constructor" must not find anything
  return t;
}

/** Save the copy. Small changes stop being written one by one long before the daily allowance runs out. */
export async function writeTable(env: Env, t: Table, now: number, important: boolean): Promise<void> {
  const day = new Date(now).toISOString().slice(0, 10);
  const n = t.writes[0] === day ? t.writes[1] : 0;
  if (!important && n >= MAX_CHANGE_WRITES) return;
  t.writes = [day, n + 1];
  await env.TABLE.put(KEY, JSON.stringify(t));
  mem = { until: Date.now() + FRESH, t };
}

/** Rebuild after a removal or a change of the main table, so it shows right away. */
export async function rebuildNow(env: Env): Promise<void> {
  const now = Date.now();
  await writeTable(env, await buildTable(env, now, await readTable(env).catch(() => null)), now, true);
}

/** The copy used to answer visitors: memory, then KV, then the database, then the last one we had. */
export async function currentTable(env: Env): Promise<Table> {
  const now = Date.now();
  if (mem && now < mem.until) return mem.t;
  const fromKv = await within(4000, readTable(env)).catch(() => null);
  if (fromKv) {
    mem = { until: now + FRESH, t: fromKv };
    return fromKv;
  }
  if (!mem) return (mem = { until: now + 5 * MIN, t: await within(8000, buildTable(env, now)) }).t;
  mem.until = now + FRESH;
  return mem.t;
}

// People who aren't in the copy, looked up in the database and remembered for a few minutes.
const extra = new Map<string, { until: number; p: Person | 'waiting' | 'gone' }>();

/** Everyone on a list that we have counts for, and how many are still being added. Never fails: without the database, those people are left out. */
export async function findPeople(env: Env, t: Table, ids: string[]): Promise<{ people: Map<string, Person>; pending: number }> {
  const now = Date.now();
  const people = new Map<string, Person>();
  const rest: string[] = [];
  let pending = 0;
  for (const id of ids) {
    const p = t.people[id];
    if (p) {
      people.set(id, p);
      continue;
    }
    const x = extra.get(id);
    if (!x || x.until < now) rest.push(id);
    else if (x.p === 'waiting') pending++;
    else if (x.p !== 'gone') people.set(id, x.p);
  }
  if (rest.length) {
    try {
      const json = JSON.stringify(rest);
      const got = await within(4000, loadPeople(env, rest, now));
      const gone = new Set(
        (
          await env.DB.prepare(
            `SELECT j.value AS id FROM json_each(?1) j LEFT JOIN people p ON p.id = j.value
             WHERE p.status = 'missing' OR j.value IN (SELECT person_id FROM hidden)`,
          )
            .bind(json)
            .all<{ id: string }>()
        ).results.map((r) => r.id),
      );
      if (extra.size > 5000) extra.clear();
      for (const id of rest) {
        const p: Person | 'waiting' | 'gone' = id in got ? got[id] : gone.has(id) ? 'gone' : 'waiting';
        extra.set(id, { until: now + (p === 'waiting' ? MIN : 5 * MIN), p });
        if (p === 'waiting') pending++;
        else if (p !== 'gone') people.set(id, p);
      }
    } catch (e) {
      console.error('people not in the copy', e instanceof Error ? e.name : 'error');
    }
  }
  return { people, pending };
}

/** Forget everything kept in memory (after a removal). */
export function forgetPeople() {
  extra.clear();
  mem = null;
}
