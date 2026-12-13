// Watches the SITE OWNER's own sessions every minute (the owner's key, the owner's data, the owner's choice).
// Focusmate's API drops a cancelled session you never joined. When you no-show, Focusmate cancels it after the
// join window, so it vanishes. Watching every minute tells the two cases apart exactly:
//   gone BEFORE its start time            -> you cancelled it (not a miss)
//   still listed at its start, gone after -> missed (never joined, then cancelled by Focusmate)
//   vanished across a gap we didn't watch -> unsure (the owner answers once)
import { Env, MIN, getMeta, setMeta } from './env';
import { FmSession, getMe, getSessions } from './focusmate';
import { classify } from '../../shared/missed';

const BACK = 3 * 60 * MIN; // fetch window starts 3h ago…
const AHEAD = 45 * 1440 * MIN; // …and reaches 45 days ahead

interface Seen {
  at: number;
  s: Record<string, [number, number, number | null, string | null]>; // id -> [start, durMin, requested, partner]
}

export async function ownerId(env: Env, key: string): Promise<string | null> {
  const cached = await getMeta(env, 'owner_id');
  if (cached) return cached;
  const me = await getMe(key);
  await setMeta(env, 'owner_id', me.userId).run();
  await setMeta(env, 'owner_name', me.name.replace(/\s*\(.*?\)\s*/g, ' ').trim() || me.name).run();
  if (me.memberSince) await setMeta(env, 'owner_since', String(Date.parse(me.memberSince))).run();
  return me.userId;
}

/** One call per minute. */
export async function watchOwner(env: Env, key: string, now: number): Promise<void> {
  let list: FmSession[];
  try {
    list = await getSessions(key, now - BACK, now + AHEAD);
  } catch {
    return; // a failed fetch must never look like a vanished session
  }
  const cur = new Map<string, FmSession>();
  for (const s of list) cur.set(s.sessionId, s);

  const prevRaw = await getMeta(env, 'owner_seen');
  const prev: Seen | null = prevRaw ? JSON.parse(prevRaw) : null;
  const stmts: D1PreparedStatement[] = [];

  // Sessions listed last time, not joined, and gone now -> pending (needs a second absent fetch).
  if (prev) {
    for (const [id, [start, dur, req, partner]] of Object.entries(prev.s)) {
      if (cur.has(id) || start < now - BACK + 30 * MIN) continue; // still there, or sliding out of the window
      stmts.push(
        env.DB.prepare(
          `INSERT OR IGNORE INTO owner_watch (session_id, start_ms, duration_min, requested_ms, partner_id, last_seen, first_absent, state)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`,
        ).bind(id, start, dur, req, partner, prev.at, now),
      );
    }
  }

  // Pending from an earlier fetch: reappeared -> forget; absent again -> final verdict.
  const pending = (
    await env.DB.prepare(`SELECT session_id, start_ms, last_seen, first_absent FROM owner_watch WHERE state = 'pending' AND first_absent < ?`)
      .bind(now)
      .all<{ session_id: string; start_ms: number; last_seen: number; first_absent: number }>()
  ).results;
  for (const p of pending) {
    if (cur.has(p.session_id)) stmts.push(env.DB.prepare('DELETE FROM owner_watch WHERE session_id = ?').bind(p.session_id));
    else
      stmts.push(
        env.DB.prepare('UPDATE owner_watch SET state = ? WHERE session_id = ?').bind(classify(p.start_ms, p.last_seen, p.first_absent), p.session_id),
      );
  }

  // Remember what is listed now (only sessions not joined yet; a joined session can't become a miss).
  const next: Seen = { at: now, s: {} };
  for (const s of list) {
    const me = s.users[0];
    if (me?.joinedAt) continue;
    const start = Date.parse(s.startTime);
    next.s[s.sessionId] = [start, Math.round(s.duration / 60000), me?.requestedAt ? Date.parse(me.requestedAt) : null, null]; // partners' ids aren't kept
  }
  stmts.push(setMeta(env, 'owner_seen', JSON.stringify(next)));
  await env.DB.batch(stmts);
}

/** Hourly: keep the owner's invite league in step with the owner's current favorites. */
export async function syncOwnerFavorites(env: Env, key: string, now: number): Promise<void> {
  const id = await ownerId(env, key);
  if (!id) return;
  // The whole history, in one-year pieces (the API's limit), so favorites met long ago are included too.
  let since = Number(await getMeta(env, 'owner_since'));
  if (!since) {
    const me = await getMe(key);
    since = me.memberSince ? Date.parse(me.memberSince) : now - 3 * 365 * 1440 * MIN;
    await setMeta(env, 'owner_since', String(since)).run();
  }
  const fav = new Set<string>([id]);
  const YEAR = 364 * 1440 * MIN;
  for (let to = now + 60 * MIN, n = 0; to > since && n < 4; to -= YEAR, n++) {
    const list = await getSessions(key, Math.max(since - 1440 * MIN, to - YEAR), to);
    for (const s of list) for (const u of s.users.slice(1)) if (u.isFavorite && u.userId) fav.add(u.userId);
  }
  const name = (await getMeta(env, 'owner_name')) ?? '';
  await env.DB.prepare(`UPDATE invites SET ids = ?, owner_name = CASE WHEN ? != '' THEN ? ELSE owner_name END, updated_at = ? WHERE owner_id = ? AND manage_hash = '-'`)
    .bind(JSON.stringify([...fav]), name, name, now, id)
    .run();
}
