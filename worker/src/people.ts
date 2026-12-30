// Refreshing public lifetime counts. Focusmate counts go up when a session ENDS, and sessions end on 5-minute
// marks, so everyone on the main table, plus people on recently viewed boards ("hot"), is swept right after each
// 5-minute mark. The main table is swept around the clock: otherwise its first visitor after a quiet spell sees
// hour-old counts, and sessions get credited long after they ended.
import { Env, MIN, setMeta } from './env';
import { FocusmateError, getUser } from './focusmate';
import { crossed } from '../../shared/achievements';
import { validTz } from '../../shared/time';

const HOT_WINDOW = 20 * MIN; // viewed in the last 20 min (last_requested is written at most every 10 min)
const PARALLEL = 6;
const SLICE = 34; // people per minute of a sweep. Fixed, so a minute with less budget can't shift the slices and skip people.

/** SQL: on the main (public) table, or viewed recently. ?1 = viewed since. */
const HOT = `(last_requested >= ?1 OR id IN (SELECT j.value FROM invites i, json_each(i.ids) j WHERE i.is_public = 1))`;

interface PersonRow {
  id: string;
  name: string;
  total: number | null;
  status: string;
  tz: string | null;
}

/** Look one person up and record a snapshot when their public count changed. Returns false on rate limit. */
async function refreshOne(env: Env, key: string, p: PersonRow, now: number): Promise<boolean> {
  try {
    const u = await getUser(key, p.id);
    const name = (u.name || '').slice(0, 80);
    const total = Number.isFinite(u.totalSessionCount) ? u.totalSessionCount : null;
    if (total == null) return true;
    const tz = validTz(u.timeZone) ? u.timeZone : p.tz;
    if (p.status === 'ok' && p.total === total && p.name === name && p.tz === tz) return true; // nothing changed: no writes
    const changed = p.total !== total;
    const stmts = [
      env.DB.prepare(
        `UPDATE people SET name = ?, total = ?, checked_at = ?, status = 'ok', changed_at = CASE WHEN ?4 THEN ?5 ELSE changed_at END,
                first_snap = CASE WHEN ?4 THEN COALESCE(first_snap, ?5) ELSE first_snap END, tz = ?7
         WHERE id = ?6`,
      ).bind(name, total, now, changed ? 1 : 0, now, p.id, tz),
    ];
    if (changed) stmts.push(env.DB.prepare('INSERT OR REPLACE INTO snapshots (person_id, ts, total) VALUES (?, ?, ?)').bind(p.id, now, total));
    // Milestones crossed since the last check (only when we saw the count before, so the date is real).
    if (changed && p.total != null)
      for (const m of crossed(p.total, total))
        stmts.push(env.DB.prepare('INSERT OR IGNORE INTO milestones (person_id, n, ts) VALUES (?, ?, ?)').bind(p.id, m, now));
    await env.DB.batch(stmts);
    return true;
  } catch (e) {
    if (e instanceof FocusmateError) {
      if (e.status === 429) return false;
      if (e.status === 404 || e.status === 400) {
        // Unknown id: remember it as missing (negative cache) so it isn't looked up again for a week.
        await env.DB.prepare(`UPDATE people SET status = 'missing', checked_at = ? WHERE id = ?`).bind(now, p.id).run();
        return true;
      }
    }
    return true; // transient error: try again next sweep
  }
}

async function refreshMany(env: Env, key: string, list: PersonRow[], now: number): Promise<{ done: number; limited: boolean }> {
  let done = 0;
  for (let i = 0; i < list.length; i += PARALLEL) {
    const res = await Promise.all(list.slice(i, i + PARALLEL).map((p) => refreshOne(env, key, p, now)));
    done += res.length;
    if (res.includes(false)) return { done, limited: true };
  }
  return { done, limited: false };
}

/** Look up one tracked person right now (one Focusmate call). Used for the site owner, every minute. */
export async function refreshPerson(env: Env, key: string, id: string, now: number): Promise<void> {
  const p = await env.DB.prepare(`SELECT id, name, total, status, tz FROM people WHERE id = ? AND status = 'ok'`).bind(id).first<PersonRow>();
  if (p) await refreshOne(env, key, p, now);
}

/** One cron tick of people refreshing, using at most `budget` Focusmate calls. */
export async function refreshPeople(env: Env, key: string, now: number, budget: number): Promise<void> {
  const minute = Math.floor(now / MIN);
  let left = budget;

  // 1. Main table and hot people: whole sweep right after each 5-minute mark (minutes 0,1,2… of the cycle).
  const hot = (
    await env.DB.prepare(`SELECT id, name, total, status, tz FROM people WHERE status = 'ok' AND ${HOT} ORDER BY id`)
      .bind(now - HOT_WINDOW)
      .all<PersonRow>()
  ).results;
  if (hot.length) {
    const slices = Math.ceil(hot.length / SLICE);
    const cycle = Math.max(5, slices);
    const k = minute % cycle;
    if (k < slices) {
      const slice = hot.slice(k * SLICE, (k + 1) * SLICE);
      const r = await refreshMany(env, key, slice, now);
      left -= r.done;
      if (r.limited) return;
      if (k === slices - 1) await setMeta(env, 'last_sweep', String(now)).run();
    }
  }

  // 2. Newly requested people (admission queue), newest requests first.
  if (left > 0) {
    const fresh = (
      await env.DB.prepare(`SELECT id, name, total, status, tz FROM people WHERE status = 'new' ORDER BY last_requested DESC LIMIT ?`)
        .bind(Math.max(0, left))
        .all<PersonRow>()
    ).results;
    const r = await refreshMany(env, key, fresh, now);
    left -= r.done;
    if (r.limited) return;
  }

  // 3. Everyone else: about hourly, spread over the hour by bucket.
  if (left > 0) {
    const cold = (
      await env.DB.prepare(
        `SELECT id, name, total, status, tz FROM people WHERE status = 'ok' AND NOT ${HOT} AND bucket = ?2 LIMIT ?3`,
      )
        .bind(now - HOT_WINDOW, minute % 60, left)
        .all<PersonRow>()
    ).results;
    await refreshMany(env, key, cold, now);
  }
}

/** Hourly clean-up. */
export async function maintain(env: Env, now: number): Promise<void> {
  const DAY = 1440 * MIN;
  const today = new Date(now).toISOString().slice(0, 10);
  const cut = now - 40 * DAY;
  // Invite links nobody opened for 90 days expire (the site owner's own link is kept).
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM invites WHERE manage_hash != '-' AND last_used < ?`).bind(now - 90 * DAY),
    // Invites show the creator's public Focusmate name, not whatever the creator typed.
    env.DB.prepare(
      `UPDATE invites SET owner_name = (SELECT p.name FROM people p WHERE p.id = invites.owner_id)
       WHERE EXISTS (SELECT 1 FROM people p WHERE p.id = invites.owner_id AND p.name != '' AND p.name != invites.owner_name)`,
    ),
  ]);
  const inInvite = `id IN (SELECT j.value FROM invites, json_each(invites.ids) j)`;
  const gone = (
    await env.DB.prepare(
      `SELECT id FROM people WHERE
         (status = 'missing' AND checked_at < ?1)                                   -- negative cache expires after a day
         OR (status IN ('new','ok') AND first_seen < ?2 AND first_seen > ?3
             AND last_requested < first_seen + ?4 AND NOT ${inInvite})             -- probation: one burst, never again
         OR (last_requested < ?5 AND NOT ${inInvite})                               -- nobody looked for 30 days
       LIMIT 500`,
    )
      .bind(now - DAY, now - 2 * DAY, now - 4 * DAY, 30 * MIN, now - 30 * DAY)
      .all<{ id: string }>()
  ).results.map((r) => r.id);
  const ids = JSON.stringify(gone);
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM snapshots WHERE person_id IN (SELECT value FROM json_each(?))`).bind(ids),
    // A person no longer tracked takes their achievement history with them (data minimisation; see the privacy policy).
    env.DB.prepare(`DELETE FROM results WHERE person_id IN (SELECT value FROM json_each(?))`).bind(ids),
    env.DB.prepare(`DELETE FROM milestones WHERE person_id IN (SELECT value FROM json_each(?))`).bind(ids),
    env.DB.prepare(`DELETE FROM people WHERE id IN (SELECT value FROM json_each(?))`).bind(ids),
    // Snapshots older than 40 days are only needed as each person's last known count before that point.
    env.DB.prepare(
      `DELETE FROM snapshots WHERE ts < ?1 AND ts < (SELECT MAX(s2.ts) FROM snapshots s2 WHERE s2.person_id = snapshots.person_id AND s2.ts < ?1)`,
    ).bind(cut),
    env.DB.prepare(`DELETE FROM owner_tokens WHERE expires_at < ?`).bind(now),
    env.DB.prepare(`DELETE FROM admit_log WHERE k < ?`).bind(String(Math.floor(now / (60 * MIN)) - 2)),
    // Invite-link limits are keyed 'inv|day|hash' (which sorts after the numeric keys above): drop past days.
    env.DB.prepare(`DELETE FROM admit_log WHERE k LIKE 'inv|%' AND k < ?`).bind(`inv|${today}`),
    env.DB.prepare(`DELETE FROM usage_seen WHERE day != ?`).bind(today),
    env.DB.prepare(`DELETE FROM guest_picks WHERE day < ?`).bind(new Date(now - 30 * DAY).toISOString().slice(0, 10)),
    env.DB.prepare(`DELETE FROM owner_watch WHERE state = 'cancelled' AND start_ms < ?`).bind(now - 7 * DAY),
    env.DB.prepare(`DELETE FROM messages WHERE created_at < ?`).bind(now - 90 * DAY),
  ]);
}
