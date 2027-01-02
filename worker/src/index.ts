// Focus League API (v3). The server never receives anyone's Focusmate key or sessions: browsers talk to
// Focusmate directly. This API only ranks PUBLIC counts, holds opt-in invite links, counts anonymous usage,
// and serves the site owner's own miss-watch.
import { Context, Hono, Next } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { HistoryRow, LeagueInfo, OwnerStats, Period, WatchRow } from '../../shared/types';
import { randomToken, sha256 } from './crypto';
import { Env, MIN, getMeta } from './env';
import { getBoard } from './leaderboard';
import { ownerId, syncOwnerFavorites, watchOwner } from './owner';
import { keepSeen, maintain, newRun, refreshOffline, refreshPeople, refreshPerson } from './people';
import { recordResults } from './results';
import { copiedHistory, deliverMessages, holdMessage, messageStatement, saveHistory } from './fallback';
import { Table, buildTable, catchUp, currentTable, forgetPeople, loadMain, readTable, rebuildNow, saveUnsaved, writeTable } from './table';
import { validTz } from '../../shared/time';

type C = Context<{ Bindings: Env }>;
const app = new Hono<{ Bindings: Env }>();

const OWNER_COOKIE = '__Host-flo';
const YEAR = 365 * 1440 * MIN;
const ID_RE = /^[A-Za-z0-9-]{6,64}$/;
const MAX_IDS = 400;
const PERIODS: Period[] = ['today', 'week', 'month', 'year', 'all'];
const ownerCookieOpts = { httpOnly: true, secure: true, sameSite: 'Strict' as const, path: '/', maxAge: 365 * 86400 };

// ---------- global middleware ----------

app.use('/api/*', async (c, next) => {
  c.header('Cache-Control', 'no-store');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'no-referrer');
  c.header('X-Frame-Options', 'DENY');
  c.header('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  c.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  c.header('Cross-Origin-Resource-Policy', 'same-origin');
  // CSRF: state-changing requests must come from this site (browsers always send Origin on cross-site POSTs).
  const m = c.req.method;
  if (m !== 'GET' && m !== 'HEAD' && m !== 'OPTIONS') {
    const origin = c.req.header('origin');
    const site = c.req.header('sec-fetch-site');
    const self = new URL(c.req.url).origin;
    if ((origin && origin !== self) || (site && site !== 'same-origin' && site !== 'none')) {
      return c.json({ error: 'forbidden' }, 403);
    }
    // Only JSON bodies: a cross-site form can't send this content type without a CORS preflight.
    if (!(c.req.header('content-type') || '').startsWith('application/json')) return c.json({ error: 'bad_request' }, 415);
  }
  await next();
});

app.use('/api/*', bodyLimit({ maxSize: 24 * 1024, onError: (c) => c.json({ error: 'too_large' }, 413) }));

function ip(c: C): string {
  const raw = c.req.header('cf-connecting-ip') || 'local';
  if (!raw.includes(':')) return raw;
  // One IPv6 /64 is one client; otherwise a single host could rotate addresses past the limits.
  const [head, tail = ''] = raw.toLowerCase().split('::');
  const h = head ? head.split(':') : [];
  const t = tail ? tail.split(':') : [];
  const full = raw.includes('::') ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t] : h;
  return full.slice(0, 4).map((x) => x.padStart(4, '0')).join(':') + '::/64';
}

/** Random salt replaced every UTC day (stored in meta, old one overwritten): hashes made with it can't be linked across days. */
async function dailySalt(env: Env): Promise<string> {
  const day = new Date().toISOString().slice(0, 10);
  const raw = await getMeta(env, 'salt');
  const cur = raw ? (JSON.parse(raw) as { day: string; s: string }) : null;
  if (cur && cur.day === day) return cur.s;
  const next = { day, s: randomToken(32) };
  await env.DB.batch([
    env.DB.prepare('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').bind('salt', JSON.stringify(next)),
    env.DB.prepare('DELETE FROM usage_seen WHERE day != ?').bind(day),
  ]);
  return next.s;
}

const clientHash = async (c: C, purpose: string) =>
  (await sha256(`${purpose}|${await dailySalt(c.env)}|${ip(c)}|${c.req.header('user-agent') ?? ''}`)).slice(0, 32);

const rateLimit = (binding: 'RL_AUTH' | 'RL_GUEST' | 'RL_MEMBER' | 'RL_PING') => async (c: C, next: Next) => {
  const rl = c.env[binding];
  if (rl) {
    const { success } = await rl.limit({ key: `${binding}:${ip(c)}` });
    if (!success) return c.json({ error: 'Too many requests. Wait a minute and try again.' }, 429);
  }
  await next();
};

async function body<T>(c: C): Promise<Partial<T>> {
  try {
    const b = await c.req.json();
    return b && typeof b === 'object' && !Array.isArray(b) ? (b as Partial<T>) : {};
  } catch {
    return {};
  }
}

function cleanIds(v: unknown): string[] | null {
  if (!Array.isArray(v) || v.length === 0 || v.length > MAX_IDS) return null;
  const out = new Set<string>();
  for (const x of v) {
    if (typeof x !== 'string' || !ID_RE.test(x)) return null;
    out.add(x);
  }
  return [...out];
}

const cleanName = (v: unknown) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 80) : '');

// ---------- owner session ----------

async function isOwner(c: C): Promise<boolean> {
  const tok = getCookie(c, OWNER_COOKIE);
  if (!tok || tok.length > 100) return false;
  const hash = await sha256(tok);
  const now = Date.now();
  // Fixed one-year lifetime (no silent renewal): a stolen cookie can't live forever.
  const row = await c.env.DB.prepare(`SELECT 1 AS ok FROM owner_tokens WHERE token_hash = ? AND kind = 'session' AND expires_at > ?`)
    .bind(hash, now)
    .first<{ ok: number }>();
  return !!row;
}

const ownerOnly = async (c: C, next: Next) => {
  if (!(await isOwner(c))) return c.json({ error: 'owner_only' }, 403);
  await next();
};

// ---------- board ----------

let tracked = { until: 0, fresh: 0, ok: 0 }; // how many people are tracked, counted at most once a minute

/** Admit unknown ids into tracking, within per-client and global limits. */
async function admit(c: C, ids: string[], now: number) {
  // Per address only (not per browser), and checked before anything that costs more.
  const k = `${Math.floor(now / (60 * MIN))}|${(await sha256(`admit|${await dailySalt(c.env)}|${ip(c)}`)).slice(0, 32)}`;
  const used = (await c.env.DB.prepare('SELECT n FROM admit_log WHERE k = ?').bind(k).first<{ n: number }>())?.n ?? 0;
  if (used >= 400) return;
  const unknown = (
    await c.env.DB.prepare(
      `SELECT j.value AS id FROM json_each(?) j LEFT JOIN people p ON p.id = j.value WHERE p.id IS NULL AND j.value NOT IN (SELECT person_id FROM hidden)`,
    )
      .bind(JSON.stringify(ids))
      .all<{ id: string }>()
  ).results.map((r) => r.id);
  if (!unknown.length) return;
  if (now > tracked.until) {
    const n = await c.env.DB.prepare(`SELECT SUM(status = 'new') AS new_n, SUM(status = 'ok') AS ok_n FROM people WHERE status IN ('new','ok')`).first<{
      new_n: number | null;
      ok_n: number | null;
    }>();
    tracked = { until: now + MIN, fresh: n?.new_n ?? 0, ok: n?.ok_n ?? 0 };
  }
  const allow = Math.min(unknown.length, 400 - used, 3000 - tracked.fresh, 20000 - tracked.fresh - tracked.ok);
  if (allow <= 0) return;
  tracked.fresh += allow;
  const take = JSON.stringify(unknown.slice(0, allow));
  await c.env.DB.batch([
    // Times get random jitter, so rows added by one request can't be grouped back into someone's list.
    c.env.DB.prepare(
      `INSERT OR IGNORE INTO people (id, name, total, checked_at, first_seen, bucket, last_requested, changed_at, status)
       SELECT value, '', NULL, 0, ?2 - abs(random()) % ?3, abs(random()) % 60, ?2 - abs(random()) % ?3, 0, 'new' FROM json_each(?1)`,
    ).bind(take, now, 10 * MIN),
    c.env.DB.prepare('INSERT INTO admit_log (k, n) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET n = n + excluded.n').bind(k, allow),
  ]);
}

app.post('/api/board', rateLimit('RL_GUEST'), async (c) => {
  const b = await body<{ ids: unknown; period: unknown; weekStart: unknown }>(c);
  const ids = cleanIds(b.ids);
  const period = PERIODS.includes(b.period as Period) ? (b.period as Period) : null;
  const weekStart = [0, 1, 6].includes(b.weekStart as number) ? (b.weekStart as number) : 1;
  if (!ids || !period) return c.json({ error: 'bad_request' }, 400);
  const now = Date.now();
  // Bookkeeping needs the database; showing the table doesn't, so it never waits for it or fails with it.
  c.executionCtx.waitUntil(track(c, ids, now).catch((e) => console.error('track', e instanceof Error ? e.name : 'error')));
  const key = `${await sha256([...ids].sort().join(','))}|${period}|${weekStart}`;
  return c.json(await getBoard(c.env, { ids, weekStart, period }, key));
});

const seen = new Map<string, number>(); // id -> when this server last noted it as viewed

/** Start counting people we don't know yet, and keep viewed people fresh. People on the main table always are. */
async function track(c: C, ids: string[], now: number) {
  const t = await currentTable(c.env);
  const main = new Set(t.main?.ids);
  const due = ids.filter((id) => !(main.has(id) && t.people[id]) && now - (seen.get(id) ?? 0) > 10 * MIN);
  if (!due.length) return;
  if (seen.size > 20000) seen.clear();
  for (const id of due) seen.set(id, now); // first, so a struggling database isn't asked again by every view
  const unknown = due.filter((id) => !t.people[id]);
  if (unknown.length) await admit(c, unknown, now);
  // Keep these people "hot" (refreshed right after each 5-minute mark). Written at most every 10 minutes,
  // with random jitter so the rows of one request can't be grouped back together.
  await c.env.DB.prepare(
    `UPDATE people SET last_requested = ?2 - abs(random()) % ?3 WHERE id IN (SELECT value FROM json_each(?1)) AND last_requested < ?2 - ?4 AND status != 'missing'`,
  )
    .bind(JSON.stringify(due), now, 2 * MIN, 10 * MIN)
    .run();
}

// ---------- the public league (the site owner's favorites): anyone can find themselves on it ----------

/** League member lists as served to browsers: people removed at their request are left out entirely. */
async function visibleIds(c: C, idsJson: string): Promise<string[]> {
  return (
    await c.env.DB.prepare('SELECT value AS id FROM json_each(?) WHERE value NOT IN (SELECT person_id FROM hidden)').bind(idsJson).all<{ id: string }>()
  ).results.map((r) => r.id);
}

app.get('/api/public', rateLimit('RL_GUEST'), async (c) => {
  const info = (await currentTable(c.env)).main;
  return info ? c.json(info) : c.json({ error: 'not_found' }, 404);
});

const histories = new Map<string, { until: number; value: unknown }>(); // new entries appear at most once a day

/** One person's recorded titles/podiums in a shared league, plus their milestone dates. Public data only. */
app.post('/api/history', rateLimit('RL_GUEST'), async (c) => {
  const b = await body<{ league: unknown; id: unknown }>(c);
  if (typeof b.id !== 'string' || !ID_RE.test(b.id) || typeof b.league !== 'string' || b.league.length > 64) return c.json({ error: 'bad_request' }, 400);
  const hk = `${b.league}|${b.id}`;
  const known = histories.get(hk);
  if (known && Date.now() < known.until) return c.json(known.value);
  let value: unknown;
  try {
    value = await readHistory(c.env, b.league, b.id);
  } catch (e) {
    // The database is unavailable: titles on the main table and milestones come from their copy.
    console.error('history', e instanceof Error ? e.name : 'error');
    const main = b.league === 'public' || (b.league !== 'none' && (await sha256(b.league)) === (await currentTable(c.env)).mainLink);
    if (!main && b.league !== 'none') return c.json({ error: 'unavailable' }, 503);
    return c.json(await copiedHistory(c.env, b.id, main));
  }
  if (histories.size >= 500) histories.clear();
  histories.set(hk, { until: Date.now() + 20 * MIN, value });
  return c.json(value);
});

async function readHistory(env: Env, code: string, id: string) {
  const league =
    code === 'public'
      ? (await env.DB.prepare('SELECT code_hash FROM invites WHERE is_public = 1 LIMIT 1').first<{ code_hash: string }>())?.code_hash
      : (await env.DB.prepare('SELECT code_hash FROM invites WHERE code_hash = ?').bind(await sha256(code)).first<{ code_hash: string }>())?.code_hash;
  const results = league
    ? (
        await env.DB.prepare('SELECT period, pkey, place, value, field FROM results WHERE person_id = ? AND league = ? ORDER BY pkey DESC LIMIT 400')
          .bind(id, league)
          .all<HistoryRow>()
      ).results
    : [];
  const milestones = (await env.DB.prepare('SELECT n, ts FROM milestones WHERE person_id = ? ORDER BY n').bind(id).all<{ n: number; ts: number }>()).results;
  return { results, milestones };
}

// ---------- invites (opt-in, the only stored person→list link) ----------

app.post('/api/league', rateLimit('RL_GUEST'), async (c) => {
  const { code } = await body<{ code: unknown }>(c);
  if (typeof code !== 'string' || code.length < 10 || code.length > 64) return c.json({ error: 'invalid_link' }, 404);
  const t = await currentTable(c.env).catch(() => null);
  if (t?.main && (await sha256(code)) === t.mainLink) return c.json(t.main); // the main table's own link needs no database
  const row = await c.env.DB.prepare('SELECT owner_id, owner_name, ids FROM invites WHERE code_hash = ?')
    .bind(await sha256(code))
    .first<{ owner_id: string; owner_name: string; ids: string }>();
  if (!row) return c.json({ error: 'invalid_link' }, 404);
  await c.env.DB.prepare('UPDATE invites SET last_used = ?1 WHERE code_hash = ?2 AND last_used < ?1 - ?3')
    .bind(Date.now(), await sha256(code), 1440 * MIN)
    .run();
  const info: LeagueInfo = { ownerId: row.owner_id, ownerName: row.owner_name, ids: await visibleIds(c, row.ids) };
  return c.json(info);
});

app.post('/api/invite', rateLimit('RL_AUTH'), async (c) => {
  const b = await body<{ ownerId: unknown; ownerName: unknown; ids: unknown; tz: unknown; weekStart: unknown }>(c);
  const ids = cleanIds(b.ids);
  const ownerName = cleanName(b.ownerName);
  const tz = validTz(b.tz) ? b.tz : 'UTC';
  const weekStart = [0, 1, 6].includes(b.weekStart as number) ? (b.weekStart as number) : 1;
  if (!ids || typeof b.ownerId !== 'string' || !ID_RE.test(b.ownerId) || !ownerName || !ids.includes(b.ownerId))
    return c.json({ error: 'bad_request' }, 400);
  const now = Date.now();
  // At most 5 new links per client per day, 1000 in total.
  const k = `inv|${new Date(now).toISOString().slice(0, 10)}|${await clientHash(c, 'invite')}`;
  const used = (await c.env.DB.prepare('SELECT n FROM admit_log WHERE k = ?').bind(k).first<{ n: number }>())?.n ?? 0;
  if (used >= 5) return c.json({ error: 'Too many new links today. Try again tomorrow.' }, 429);
  const count = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM invites').first<{ n: number }>();
  if ((count?.n ?? 0) >= 1000) return c.json({ error: 'Invite links are full right now. Try again later.' }, 503);
  // Show the creator's public Focusmate name when we know it, not whatever was typed.
  const known = await c.env.DB.prepare(`SELECT name FROM people WHERE id = ? AND name != ''`).bind(b.ownerId).first<{ name: string }>();
  const code = randomToken(18);
  // The site owner's own link is kept in step with their favorites by the server; anyone else gets a manage
  // token that only their device holds.
  const owner = (await isOwner(c)) && b.ownerId === (await getMeta(c.env, 'owner_id'));
  const manage = owner ? null : randomToken(24);
  const stmts = [];
  if (owner) stmts.push(c.env.DB.prepare(`DELETE FROM invites WHERE owner_id = ? AND manage_hash = '-'`).bind(b.ownerId));
  stmts.push(
    c.env.DB.prepare(
      `INSERT INTO invites (code_hash, manage_hash, owner_id, owner_name, ids, created_at, updated_at, last_used, tz, week_start, is_public)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?6, ?8, ?9, ?10)`,
    ).bind(await sha256(code), manage ? await sha256(manage) : '-', b.ownerId, known?.name ?? ownerName, JSON.stringify(ids), now, now, tz, weekStart, owner ? 1 : 0),
  );
  stmts.push(c.env.DB.prepare('INSERT INTO admit_log (k, n) VALUES (?, 1) ON CONFLICT(k) DO UPDATE SET n = n + 1').bind(k));
  await c.env.DB.batch(stmts);
  if (owner) await rebuildNow(c.env);
  return c.json({ code, manage });
});

app.put('/api/invite', rateLimit('RL_MEMBER'), async (c) => {
  const b = await body<{ manage: unknown; ownerName: unknown; ids: unknown; tz: unknown; weekStart: unknown }>(c);
  const ids = cleanIds(b.ids);
  const ownerName = cleanName(b.ownerName);
  const tz = validTz(b.tz) ? b.tz : null;
  const ws = [0, 1, 6].includes(b.weekStart as number) ? (b.weekStart as number) : null;
  if (!ids || !ownerName || typeof b.manage !== 'string' || b.manage.length > 64) return c.json({ error: 'bad_request' }, 400);
  const r = await c.env.DB.prepare(
    `UPDATE invites SET ids = ?1, owner_name = COALESCE((SELECT name FROM people WHERE id = invites.owner_id AND name != ''), ?2), updated_at = ?3,
            tz = COALESCE(?5, tz), week_start = COALESCE(?6, week_start)
     WHERE manage_hash = ?4 AND json_array_length(?1) > 0 AND EXISTS (SELECT 1 FROM json_each(?1) WHERE value = invites.owner_id)`,
  )
    .bind(JSON.stringify(ids), ownerName, Date.now(), await sha256(b.manage), tz, ws)
    .run();
  return r.meta.changes ? c.json({ ok: true }) : c.json({ error: 'invalid_link' }, 404);
});

app.delete('/api/invite', rateLimit('RL_AUTH'), async (c) => {
  const b = await body<{ manage: unknown }>(c);
  if (typeof b.manage === 'string' && b.manage.length <= 64) {
    await c.env.DB.prepare('DELETE FROM invites WHERE manage_hash = ?').bind(await sha256(b.manage)).run();
    return c.json({ ok: true });
  }
  if (await isOwner(c)) {
    await c.env.DB.prepare(`DELETE FROM invites WHERE manage_hash = '-'`).run();
    await rebuildNow(c.env);
    return c.json({ ok: true });
  }
  return c.json({ error: 'bad_request' }, 400);
});

// ---------- anonymous usage ----------

const PING = ['visit', 'connect', 'guest', 'invite', 'pick'] as const;

app.post('/api/ping', rateLimit('RL_PING'), async (c) => {
  const b = await body<{ e: unknown; id: unknown }>(c);
  const e = PING.find((x) => x === b.e);
  if (!e) return c.json({ error: 'bad_request' }, 400);
  const db = c.env.DB;
  const day = new Date().toISOString().slice(0, 10);
  // Daily uniques only: hash(daily salt + ip + browser). The salt is replaced every day and the day's hashes
  // are deleted, so nobody can be followed from one day to the next. Repeat pings write nothing.
  const h = await clientHash(c, 'ping');
  const seen = await db.prepare('INSERT OR IGNORE INTO usage_seen (day, metric, h) VALUES (?, ?, ?)').bind(day, e, h).run();
  if (!seen.meta.changes) return c.json({ ok: true });
  const stmts = [db.prepare('INSERT INTO usage_daily (day, metric, n) VALUES (?, ?, 1) ON CONFLICT(day, metric) DO UPDATE SET n = n + 1').bind(day, e + '_u')];
  if (e === 'pick' && typeof b.id === 'string' && ID_RE.test(b.id))
    stmts.push(
      db.prepare(
        `INSERT INTO guest_picks (day, person_id, n) SELECT ?1, ?2, 1 WHERE EXISTS (SELECT 1 FROM people WHERE id = ?2 AND status = 'ok')
         ON CONFLICT(day, person_id) DO UPDATE SET n = n + 1`,
      ).bind(day, b.id),
    );
  await db.batch(stmts);
  return c.json({ ok: true });
});

// ---------- contact (read only by the site owner) ----------

app.post('/api/contact', rateLimit('RL_AUTH'), async (c) => {
  const b = await body<{ kind: unknown; body: unknown; replyTo: unknown; personId: unknown }>(c);
  const kind = ['idea', 'remove', 'other'].includes(b.kind as string) ? (b.kind as string) : null;
  const text = typeof b.body === 'string' ? b.body.replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, 2000) : '';
  const reply = typeof b.replyTo === 'string' ? b.replyTo.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 200) : '';
  const person = typeof b.personId === 'string' && ID_RE.test(b.personId) ? b.personId : null;
  if (!kind || (!text && kind !== 'remove')) return c.json({ error: 'bad_request' }, 400);
  const m = { kind, text, reply: reply || null, person, at: Date.now() };
  const full = () => c.json({ error: 'The inbox is full right now. Please try again later.' }, 503);
  try {
    const n = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM messages').first<{ n: number }>();
    if ((n?.n ?? 0) >= 2000) return full();
    await messageStatement(c.env, m).run();
  } catch {
    if (!(await holdMessage(c.env, m))) return full(); // the database is unavailable: delivered when it's back
  }
  return c.json({ ok: true });
});

// ---------- site owner ----------

app.post('/api/owner/claim', rateLimit('RL_AUTH'), async (c) => {
  const { token } = await body<{ token: unknown }>(c);
  if (typeof token !== 'string' || token.length > 100) return c.json({ error: 'invalid_link' }, 400);
  // Single use: the DELETE either removes the link or finds nothing.
  const row = await c.env.DB.prepare(`DELETE FROM owner_tokens WHERE token_hash = ? AND kind = 'link' AND expires_at > ? RETURNING token_hash`)
    .bind(await sha256(token), Date.now())
    .first();
  if (!row) return c.json({ error: 'invalid_link' }, 400);
  const session = randomToken();
  await c.env.DB.prepare(`INSERT INTO owner_tokens (token_hash, kind, expires_at) VALUES (?, 'session', ?)`)
    .bind(await sha256(session), Date.now() + YEAR)
    .run();
  setCookie(c, OWNER_COOKIE, session, ownerCookieOpts);
  return c.json({ ok: true });
});

app.get('/api/owner', async (c) => {
  if (!(await isOwner(c))) return c.json({ owner: false });
  const id = await getMeta(c.env, 'owner_id');
  const inv = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM invites WHERE manage_hash = '-'`).first<{ n: number }>();
  return c.json({ owner: true, id, invite: (inv?.n ?? 0) > 0 });
});

app.post('/api/owner/logout', async (c) => {
  // Signs the owner out everywhere (all owner sessions).
  if (await isOwner(c)) await c.env.DB.prepare(`DELETE FROM owner_tokens WHERE kind = 'session'`).run();
  deleteCookie(c, OWNER_COOKIE, { path: '/', secure: true });
  return c.json({ ok: true });
});

app.get('/api/owner/watch', ownerOnly, async (c) => {
  const rows = (
    await c.env.DB.prepare(`SELECT session_id, start_ms, duration_min, requested_ms, partner_id, state FROM owner_watch WHERE state != 'pending' ORDER BY start_ms`).all<{
      session_id: string;
      start_ms: number;
      duration_min: number;
      requested_ms: number | null;
      partner_id: string | null;
      state: WatchRow['state'];
    }>()
  ).results;
  const out: WatchRow[] = rows.map((r) => ({
    id: r.session_id,
    start: r.start_ms,
    duration: r.duration_min,
    requested: r.requested_ms,
    partner: r.partner_id,
    state: r.state,
  }));
  return c.json({ rows: out });
});

app.post('/api/owner/watch', ownerOnly, async (c) => {
  const b = await body<{ id: unknown; state: unknown }>(c);
  if (typeof b.id !== 'string' || b.id.length > 80 || (b.state !== 'missed' && b.state !== 'cancelled')) return c.json({ error: 'bad_request' }, 400);
  await c.env.DB.prepare(`UPDATE owner_watch SET state = ? WHERE session_id = ? AND state = 'unsure'`).bind(b.state, b.id).run();
  return c.json({ ok: true });
});

app.get('/api/owner/stats', ownerOnly, async (c) => {
  const since = new Date(Date.now() - 30 * 1440 * MIN).toISOString().slice(0, 10);
  const daily = (
    await c.env.DB.prepare('SELECT day, metric, n FROM usage_daily WHERE day >= ? ORDER BY day DESC').bind(since).all<{ day: string; metric: string; n: number }>()
  ).results;
  const byDay = new Map<string, Record<string, number>>();
  for (const r of daily) {
    if (!byDay.has(r.day)) byDay.set(r.day, {});
    byDay.get(r.day)![r.metric] = r.n;
  }
  const picks = (
    await c.env.DB.prepare(
      `SELECT g.person_id AS id, COALESCE(p.name, '') AS name, SUM(g.n) AS n FROM guest_picks g LEFT JOIN people p ON p.id = g.person_id
       WHERE g.day >= ? GROUP BY g.person_id ORDER BY n DESC LIMIT 50`,
    )
      .bind(since)
      .all<{ id: string; name: string; n: number }>()
  ).results;
  const tracked = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM people WHERE status = 'ok'`).first<{ n: number }>();
  const invites = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM invites').first<{ n: number }>();
  const out: OwnerStats = {
    days: [...byDay].map(([day, metrics]) => ({ day, metrics })),
    picks,
    tracked: tracked?.n ?? 0,
    invites: invites?.n ?? 0,
  };
  return c.json(out);
});

app.get('/api/owner/messages', ownerOnly, async (c) => {
  const rows = (
    await c.env.DB.prepare(
      `SELECT m.id, m.kind, m.body, m.reply_to, m.person_id, m.created_at, p.name, (h.person_id IS NOT NULL) AS hidden
       FROM messages m LEFT JOIN people p ON p.id = m.person_id LEFT JOIN hidden h ON h.person_id = m.person_id
       ORDER BY m.created_at DESC LIMIT 200`,
    ).all()
  ).results;
  const hidden = (
    await c.env.DB.prepare('SELECT h.person_id AS id, COALESCE(p.name, h.person_id) AS name FROM hidden h LEFT JOIN people p ON p.id = h.person_id').all()
  ).results;
  return c.json({ messages: rows, hidden });
});

app.post('/api/owner/hide', ownerOnly, async (c) => {
  const b = await body<{ id: unknown; hide: unknown }>(c);
  if (typeof b.id !== 'string' || !ID_RE.test(b.id)) return c.json({ error: 'bad_request' }, 400);
  if (b.hide === false) await c.env.DB.prepare('DELETE FROM hidden WHERE person_id = ?').bind(b.id).run();
  else
    await c.env.DB.batch([
      c.env.DB.prepare('INSERT OR IGNORE INTO hidden (person_id, created_at) VALUES (?, ?)').bind(b.id, Date.now()),
      c.env.DB.prepare('DELETE FROM results WHERE person_id = ?').bind(b.id),
      c.env.DB.prepare('DELETE FROM milestones WHERE person_id = ?').bind(b.id),
      c.env.DB.prepare('DELETE FROM guest_picks WHERE person_id = ?').bind(b.id),
      // Erase what we hold about them; only the bare id stays in `hidden` so they are never added again.
      c.env.DB.prepare('DELETE FROM snapshots WHERE person_id = ?').bind(b.id),
      c.env.DB.prepare('DELETE FROM people WHERE id = ?').bind(b.id),
      // Invite links they created go too (their name was shown on them). The site's own main table is kept.
      c.env.DB.prepare(`DELETE FROM invites WHERE owner_id = ? AND manage_hash != '-'`).bind(b.id),
    ]);
  forgetPeople();
  histories.clear();
  await rebuildNow(c.env);
  await saveHistory(c.env);
  return c.json({ ok: true });
});

app.post('/api/owner/messages/delete', ownerOnly, async (c) => {
  const b = await body<{ id: unknown }>(c);
  if (typeof b.id !== 'number') return c.json({ error: 'bad_request' }, 400);
  await c.env.DB.prepare('DELETE FROM messages WHERE id = ?').bind(b.id).run();
  return c.json({ ok: true });
});

/** Is the table being kept fresh? (For checking from outside; costs no database work.) */
app.get('/api/health', rateLimit('RL_GUEST'), async (c) => {
  const t = await currentTable(c.env);
  const minutes = t.sweep ? Math.round((Date.now() - t.sweep) / MIN) : null;
  const ok = minutes != null && minutes <= 15;
  return c.json({ ok, minutesSinceUpdate: minutes, people: Object.keys(t.people).length, database: t.db, waitingToBeSaved: t.unsaved.length }, ok ? 200 : 503);
});
app.all('/api/*', (c) => c.json({ error: 'not_found' }, 404));
app.onError((err, c) => {
  // Never log request bodies; only the error type and a short message.
  console.error('unhandled', err instanceof Error ? err.name + ': ' + err.message.slice(0, 160) : 'error');
  return c.json({ error: 'server_error' }, 500);
});

// ---------- cron: every minute ----------

const BUDGET = 45; // Cloudflare free plan: 50 outgoing requests per run

async function runCron(env: Env, scheduledTime: number) {
  const key = env.FM_SERVICE_KEY;
  if (!key) return;
  const now = scheduledTime || Date.now();
  const minute = Math.floor(now / MIN);
  let old: Table | null;
  try {
    old = await readTable(env);
  } catch {
    // The copy can't be read right now (different from not existing yet): keep the database going and leave the copy alone.
    console.error('copy unavailable');
    await onlineMinute(env, key, now, newRun(false)).catch(() => {});
    return;
  }
  let t: Table | null = old;
  let changed = !old;
  let online = true;
  try {
    // First whatever was seen while the database was unavailable. This also tells us whether it works now.
    if (t) changed = (await saveUnsaved(env, t)) || changed;
    else t = await buildTable(env, now);
    if (t.unsaved.length) online = false; // more than fits in one go: finish next minute
  } catch (e) {
    console.error('database unavailable', e instanceof Error ? e.message.slice(0, 120) : 'error');
    online = false;
  }
  if (online && t && now - t.at > 6 * MIN) changed = true; // earlier runs couldn't update the copy: catch up now
  if (!t) return; // no copy and no database: nothing to work with
  const run = newRun(!online);
  if (online) {
    // Each job on its own, so one failing never stops the others.
    const job = (name: string, f: () => Promise<unknown>) =>
      f().catch((e) => {
        console.error(name, e instanceof Error ? e.message.slice(0, 120) : 'error');
        online = false; // a daily limit lets some requests through and refuses others: one refusal is enough to know
      });
    await job('minute', () => onlineMinute(env, key, now, run));
    if (minute % 60 === 7)
      await job('maintain', async () => {
        for (const id of await maintain(env, now)) delete t!.people[id];
        changed = true;
      });
    if (minute % 60 === 11)
      await job('main', async () => {
        Object.assign(t!, await loadMain(env));
        changed = true;
      });
    if (minute % 15 === 3) await job('results', async () => void ((await recordResults(env, now)) && (await saveHistory(env))));
    if (minute % 60 === 9) await job('messages', () => deliverMessages(env));
    if (minute % 360 === 7) await job('rebuild', async () => void (t = await buildTable(env, now, t)));
    else if (run.saved || run.gone || run.swept || changed) await job('catch up', () => catchUp(env, t!, now));
  }
  // Without the database, the copy itself says who to check (unless this run already did its share of lookups).
  if (!online && !run.lookups) {
    run.offline = true;
    await refreshOffline(env, key, t, now, run);
  }
  keepSeen(t, run);
  if (run.swept) t.sweep = now;
  if (t.db !== online) changed = true;
  t.db = online;
  if (run.swept || run.saved || run.gone || run.unsaved.length || changed) await writeTable(env, t, now, run.swept || !old).catch((e) => console.error('copy not saved', e instanceof Error ? e.message.slice(0, 120) : 'error'));
}

async function onlineMinute(env: Env, key: string, now: number, run: ReturnType<typeof newRun>) {
  const minute = Math.floor(now / MIN);
  let budget = BUDGET;
  try {
    const owner = await ownerId(env, key);
    if (owner) {
      await watchOwner(env, key, now);
      await refreshPerson(env, key, owner, now, run);
      budget -= 2;
      if (minute % 60 === 11) {
        await syncOwnerFavorites(env, key, now);
        budget -= 4;
      }
    }
  } catch (e) {
    console.error('owner watch', e instanceof Error ? e.name : 'error');
  }
  await refreshPeople(env, key, now, budget, run);
}

export default {
  fetch: app.fetch,
  async scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runCron(env, event.scheduledTime));
  },
} satisfies ExportedHandler<Env>;
