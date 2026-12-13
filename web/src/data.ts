// Your Focusmate data, kept on this device only (encrypted, see vault.ts). Fetched straight from Focusmate.
import { classify } from '../../shared/missed';
import { DAY } from '../../shared/time';
import type { SessionRow, WatchRow } from '../../shared/types';
import { fm, type FmSession } from './fm';
import { getSecret, putSecret } from './vault';

const MIN = 60_000;
const YEAR_CHUNK = 364 * DAY;
const RECENT_BACK = 2 * DAY;
const AHEAD = 45 * DAY;

export interface Profile {
  id: string;
  name: string;
  tz: string;
  photoUrl: string | null;
  memberSince: string | null;
  total: number;
}

interface CS {
  start: number;
  dur: number; // minutes
  title: string | null;
  req: number | null;
  joined: number | null;
  completed: boolean;
  partner: string | null;
  fav: boolean;
}

export interface Tomb {
  start: number;
  dur: number;
  req: number | null;
  partner: string | null;
  lastSeen: number;
  firstAbsent: number;
  state: 'pending' | 'missed' | 'cancelled' | 'unsure';
  server?: boolean;
}

export interface Store {
  v: 1;
  profile: Profile;
  sessions: Record<string, CS>;
  fullAt: number;
  yearAt: number;
  meAt: number;
  seen: { at: number; s: Record<string, [number, number, number | null, string | null]> } | null;
  tombs: Record<string, Tomb>;
  names: Record<string, string>;
}

const toProfile = (m: Awaited<ReturnType<typeof fm.me>>): Profile => ({
  id: m.userId,
  name: m.name,
  tz: m.timeZone || 'UTC',
  photoUrl: m.photoUrl && /^https:\/\/media\.focusmate\.com\//.test(m.photoUrl) ? m.photoUrl : null,
  memberSince: m.memberSince ?? null,
  total: m.totalSessionCount ?? 0,
});

function compact(s: FmSession): CS {
  const me = s.users[0] ?? ({} as FmSession['users'][number]);
  const other = s.users[1];
  return {
    start: Date.parse(s.startTime),
    dur: Math.round(s.duration / 60000),
    title: s.title ? String(s.title).slice(0, 300) : null,
    req: me.requestedAt ? Date.parse(me.requestedAt) : null,
    joined: me.joinedAt ? Date.parse(me.joinedAt) : null,
    completed: !!me.completed,
    partner: other?.userId ?? null,
    fav: !!other?.isFavorite,
  };
}

// ---------- key & store ----------

export const loadKey = () => getSecret<string>('apiKey');
export const loadStore = () => getSecret<Store>('store');
export const saveStore = (s: Store) => putSecret('store', s);

/** Check a key with Focusmate, then keep it on this device. */
export async function connect(key: string): Promise<Store> {
  const me = await fm.me(key);
  await putSecret('apiKey', key);
  const prev = await loadStore();
  const store: Store =
    prev && prev.profile.id === me.userId
      ? { ...prev, profile: toProfile(me) }
      : { v: 1, profile: toProfile(me), sessions: {}, fullAt: 0, yearAt: 0, meAt: Date.now(), seen: null, tombs: {}, names: {} };
  await saveStore(store);
  return store;
}

/** Replace cached sessions that start in [from, to] with what Focusmate returns now. */
function replaceRange(store: Store, list: FmSession[], from: number, to: number) {
  for (const [id, s] of Object.entries(store.sessions)) if (s.start >= from && s.start <= to) delete store.sessions[id];
  for (const s of list) store.sessions[s.sessionId] = compact(s);
}

/** Whole history, newest first (one call per year). */
export async function fullLoad(key: string, store: Store, onProgress: (p: number) => void): Promise<void> {
  const now = Date.now();
  const since = store.profile.memberSince ? Date.parse(store.profile.memberSince) : now - 5 * 365 * DAY;
  const end = now + AHEAD;
  const chunks: [number, number][] = [];
  for (let to = end; to > since; to -= YEAR_CHUNK) chunks.push([Math.max(since - DAY, to - YEAR_CHUNK), to]);
  let done = 0;
  for (const [a, b] of chunks) {
    replaceRange(store, await fm.sessions(key, a, b), a, b);
    onProgress(++done / chunks.length);
  }
  store.fullAt = store.yearAt = now;
  await saveStore(store);
}

/**
 * Every minute while the site is open: the last two days and everything booked ahead.
 * Also notices booked sessions that vanished (see shared/missed.ts).
 */
export async function refreshRecent(key: string, store: Store): Promise<void> {
  const now = Date.now();
  const from = now - RECENT_BACK;
  const list = await fm.sessions(key, from, now + AHEAD); // throws on failure: a failed fetch never counts as "vanished"
  const ids = new Set(list.map((s) => s.sessionId));

  // Pending from the previous fetch: back again -> forget; absent twice in a row -> verdict.
  for (const [id, t] of Object.entries(store.tombs)) {
    if (t.state !== 'pending' || t.server) continue;
    if (ids.has(id)) delete store.tombs[id];
    else if (t.firstAbsent < now) t.state = classify(t.start, t.lastSeen, t.firstAbsent);
  }
  // Listed last time, not joined, gone now.
  const prev = store.seen;
  if (prev) {
    for (const [id, [start, dur, req, partner]] of Object.entries(prev.s)) {
      if (ids.has(id) || store.tombs[id] || start < from + 30 * MIN) continue;
      store.tombs[id] = { start, dur, req, partner, lastSeen: prev.at, firstAbsent: now, state: 'pending' };
    }
  }
  replaceRange(store, list, from, now + AHEAD);
  const seen: Store['seen'] = { at: now, s: {} };
  for (const s of list) {
    const c = compact(s);
    if (!c.joined) seen.s[s.sessionId] = [c.start, c.dur, c.req, c.partner];
  }
  store.seen = seen;

  if (now - store.meAt > 5 * MIN) {
    store.profile = toProfile(await fm.me(key));
    store.meAt = now;
  }
  // Once a day: the past year again (favorites change, late corrections).
  if (now - store.yearAt > DAY) {
    replaceRange(store, await fm.sessions(key, now - YEAR_CHUNK, from), now - YEAR_CHUNK, from - 1);
    store.yearAt = now;
  }
  await saveStore(store);
}

/** The site owner's server-side watch is authoritative for their own account. */
export function mergeWatch(store: Store, rows: WatchRow[]) {
  for (const r of rows) {
    if (store.sessions[r.id]) continue;
    store.tombs[r.id] = {
      start: r.start,
      dur: r.duration,
      req: r.requested,
      partner: r.partner,
      lastSeen: 0,
      firstAbsent: 0,
      state: r.state,
      server: true,
    };
  }
}

export async function resolveTomb(store: Store, id: string, state: 'missed' | 'cancelled') {
  const t = store.tombs[id];
  if (!t) return;
  t.state = state;
  await saveStore(store);
}

// ---------- views for the UI ----------

export interface Rows {
  rows: SessionRow[];
  gone: boolean[]; // true = never joined, then removed by Focusmate
}

export function sessionRows(store: Store): Rows {
  const rows: SessionRow[] = [];
  const gone: boolean[] = [];
  for (const s of Object.values(store.sessions)) {
    rows.push([s.start, s.dur, s.completed ? 1 : 0, s.joined == null ? null : Math.round((s.joined - s.start) / 1000), s.partner, s.title, s.req]);
    gone.push(false);
  }
  for (const [id, t] of Object.entries(store.tombs)) {
    if (t.state !== 'missed' || store.sessions[id]) continue;
    rows.push([t.start, t.dur, 0, null, t.partner, null, t.req]);
    gone.push(true);
  }
  // Oldest first.
  const order = rows.map((_, i) => i).sort((a, b) => rows[a][0] - rows[b][0]);
  return { rows: order.map((i) => rows[i]), gone: order.map((i) => gone[i]) };
}

/** Favorites (current status, from the latest session with each partner), plus yourself. */
export function favorites(store: Store): string[] {
  const latest = new Map<string, { start: number; fav: boolean }>();
  for (const s of Object.values(store.sessions)) {
    if (!s.partner) continue;
    const l = latest.get(s.partner);
    if (!l || s.start > l.start) latest.set(s.partner, { start: s.start, fav: s.fav });
  }
  const out = [store.profile.id];
  for (const [id, l] of latest) if (l.fav && id !== store.profile.id) out.push(id);
  return out.slice(0, 400);
}

/** Completed sessions together, per partner. */
export function partnerCounts(store: Store): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of Object.values(store.sessions)) if (s.completed && s.partner) out[s.partner] = (out[s.partner] ?? 0) + 1;
  return out;
}

export function unsure(store: Store): ({ id: string } & Tomb)[] {
  return Object.entries(store.tombs)
    .filter(([, t]) => t.state === 'unsure')
    .map(([id, t]) => ({ id, ...t }))
    .sort((a, b) => b.start - a.start);
}

/** Names of partners who aren't on your board, looked up directly from Focusmate with your key. */
export async function lookupNames(key: string, store: Store, ids: string[]): Promise<boolean> {
  const todo = [...new Set(ids)].filter((id) => id && !(id in store.names)).slice(0, 12);
  if (!todo.length) return false;
  await Promise.all(
    todo.map(async (id) => {
      try {
        store.names[id] = (await fm.user(key, id)).name || '';
      } catch {
        store.names[id] = '';
      }
    }),
  );
  await saveStore(store);
  return true;
}
