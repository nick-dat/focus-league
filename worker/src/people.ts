// Refreshing public lifetime counts. Focusmate counts go up when a session ENDS, and sessions end on 5-minute
// marks, so everyone on the main table, plus people on recently viewed boards ("hot"), is swept right after each
// 5-minute mark. The main table is swept around the clock: otherwise its first visitor after a quiet spell sees
// hour-old counts, and sessions get credited long after they ended.
import { Env, MIN, setMeta } from './env';
import { FocusmateError, getUser } from './focusmate';
import { newYearWindow, validTz } from '../../shared/time';
import { Change, Table, applyChange, changeStatements } from './table';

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

/** What one cron run found out. */
export interface Run {
  offline: boolean; // the database is unavailable: don't try it
  seen: Change[]; // everything Focusmate told us, changed or not
  saved: number; // changes written to the database
  gone: number; // people Focusmate no longer knows
  lookups: number; // people looked up on Focusmate by a sweep
  unsaved: Change[]; // changes it couldn't take
  swept: boolean; // everyone on the main table has now been checked
  failed: number; // lookups Focusmate didn't answer
}

export const newRun = (offline: boolean): Run => ({ offline, seen: [], saved: 0, gone: 0, lookups: 0, unsaved: [], swept: false, failed: 0 });

/** Look one person up and record a snapshot when their public count changed. Returns false on rate limit. */
async function refreshOne(env: Env, key: string, p: PersonRow, now: number, run: Run): Promise<boolean> {
  let u;
  try {
    u = await getUser(key, p.id);
  } catch (e) {
    if (e instanceof FocusmateError) {
      if (e.status === 429) return false;
      if ((e.status === 404 || e.status === 400) && !run.offline) {
        // Unknown id: remember it as missing (negative cache) so it isn't looked up again for a week.
        await env.DB.prepare(`UPDATE people SET status = 'missing', checked_at = ? WHERE id = ?`).bind(now, p.id).run().catch(() => {});
        run.gone++;
        return true;
      }
    }
    run.failed++;
    return true; // transient error: try again next sweep
  }
  const name = (u.name || '').slice(0, 80);
  const total = Number.isFinite(u.totalSessionCount) ? u.totalSessionCount : null;
  if (total == null) return true;
  const tz = validTz(u.timeZone) ? u.timeZone : p.tz;
  const change: Change = [p.id, now, total, name, tz];
  run.seen.push(change);
  if (p.status === 'ok' && p.total === total && p.name === name && p.tz === tz) return true; // nothing changed: no writes
  if (run.offline) run.unsaved.push(change);
  else
    try {
      await env.DB.batch(changeStatements(env, change, p.total));
      run.saved++;
    } catch {
      run.unsaved.push(change); // kept in the prepared copy, and saved later with its real time
    }
  return true;
}

async function refreshMany(env: Env, key: string, list: PersonRow[], now: number, run: Run): Promise<{ done: number; limited: boolean; worked: boolean }> {
  const before = run.failed;
  let done = 0;
  for (let i = 0; i < list.length; i += PARALLEL) {
    const res = await Promise.all(list.slice(i, i + PARALLEL).map((p) => refreshOne(env, key, p, now, run)));
    done += res.length;
    run.lookups += res.length;
    if (res.includes(false)) return { done, limited: true, worked: false };
  }
  return { done, limited: false, worked: (run.failed - before) * 2 <= list.length }; // "updated" must not be claimed while Focusmate is down
}

/** Look up one tracked person right now (one Focusmate call). Used for the site owner, every minute. */
export async function refreshPerson(env: Env, key: string, id: string, now: number, run: Run): Promise<void> {
  const p = await env.DB.prepare(`SELECT id, name, total, status, tz FROM people WHERE id = ? AND status = 'ok'`).bind(id).first<PersonRow>();
  if (p) await refreshOne(env, key, p, now, run);
}

/** One cron tick of people refreshing, using at most `budget` Focusmate calls. */
export async function refreshPeople(env: Env, key: string, now: number, budget: number, run: Run): Promise<void> {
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
      const r = await refreshMany(env, key, slice, now, run);
      left -= r.done;
      if (r.limited) return;
      if (k === slices - 1 && r.worked) {
        run.swept = true;
        await setMeta(env, 'last_sweep', String(now)).run();
      }
    }
  }

  // 2. Newly requested people (admission queue), newest requests first.
  if (left > 0) {
    const fresh = (
      await env.DB.prepare(`SELECT id, name, total, status, tz FROM people WHERE status = 'new' ORDER BY last_requested DESC LIMIT ?`)
        .bind(Math.max(0, left))
        .all<PersonRow>()
    ).results;
    const r = await refreshMany(env, key, fresh, now, run);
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
    await refreshMany(env, key, cold, now, run);
  }
}

/** The same sweep while the database is unavailable: who to check, and their last counts, come from the prepared copy. */
export async function refreshOffline(env: Env, key: string, t: Table, now: number, run: Run): Promise<void> {
  const main = new Set(t.main?.ids);
  const ids = Object.keys(t.people).sort((a, b) => Number(main.has(b)) - Number(main.has(a)) || (a < b ? -1 : 1));
  const row = (id: string): PersonRow => ({ id, name: t.people[id].n, total: t.people[id].c, status: 'ok', tz: t.people[id].z });
  const slices = Math.ceil(ids.length / SLICE);
  const k = Math.floor(now / MIN) % Math.max(5, slices);
  const list = ids.slice(k * SLICE, (k + 1) * SLICE).map(row);
  const me = t.main?.ownerId;
  if (me && t.people[me] && !list.some((p) => p.id === me)) list.push(row(me)); // the owner: every minute, as usual
  const r = await refreshMany(env, key, list, now, run);
  const lastOfMain = Math.max(0, Math.ceil(ids.filter((id) => main.has(id)).length / SLICE) - 1);
  if (r.worked && k === lastOfMain) run.swept = true;
}

/** Make the prepared copy show what Focusmate just said, and remember what the database couldn't take. */
export function keepSeen(t: Table, run: Run) {
  for (const c of run.unsaved) if (applyChange(t, c)) t.unsaved.push(c);
  // Usually there already. If not, the database knew but couldn't be read: its exact times follow with the next catch-up.
  for (const c of run.seen) applyChange(t, c);
}

/** Hourly clean-up. Returns the people no longer tracked. */
export async function maintain(env: Env, now: number): Promise<string[]> {
  const DAY = 1440 * MIN;
  const today = new Date(now).toISOString().slice(0, 10);
  const cut = now - 40 * DAY;
  const [nyFrom, nyTo] = newYearWindow(now);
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
    // Of counts older than 40 days, only each person's last one is needed, plus those the year's total starts from.
    env.DB.prepare(
      `DELETE FROM snapshots WHERE ts < ?1 AND ts < (SELECT MAX(s2.ts) FROM snapshots s2 WHERE s2.person_id = snapshots.person_id AND s2.ts < ?1)
         AND ts NOT BETWEEN ?2 AND ?3
         AND ts != COALESCE((SELECT MAX(s3.ts) FROM snapshots s3 WHERE s3.person_id = snapshots.person_id AND s3.ts < ?2), -1)`,
    ).bind(cut, nyFrom, nyTo),
    env.DB.prepare(`DELETE FROM owner_tokens WHERE expires_at < ?`).bind(now),
    env.DB.prepare(`DELETE FROM admit_log WHERE k < ?`).bind(String(Math.floor(now / (60 * MIN)) - 2)),
    // Invite-link limits are keyed 'inv|day|hash' (which sorts after the numeric keys above): drop past days.
    env.DB.prepare(`DELETE FROM admit_log WHERE k LIKE 'inv|%' AND k < ?`).bind(`inv|${today}`),
    env.DB.prepare(`DELETE FROM usage_seen WHERE day != ?`).bind(today),
    env.DB.prepare(`DELETE FROM guest_picks WHERE day < ?`).bind(new Date(now - 30 * DAY).toISOString().slice(0, 10)),
    env.DB.prepare(`DELETE FROM owner_watch WHERE state = 'cancelled' AND start_ms < ?`).bind(now - 7 * DAY),
    env.DB.prepare(`DELETE FROM messages WHERE created_at < ?`).bind(now - 90 * DAY),
  ]);
  return gone;
}
