// What visitors can still do while the database is unavailable, besides seeing the table: look at titles and
// milestones (from a copy made whenever new results are recorded), and write to us (kept until the database is back).
import type { HistoryRow } from '../../shared/types';
import { Env } from './env';

const HISTORY = 'history';
const MSG = 'msg:';
const MAX_WAITING = 40; // so messages can never use up KV's daily writes, which the table needs

interface Copy {
  r: Record<string, string>; // person -> "day,2027-01-01,place,value,field;…", newest first
  m: Record<string, string>; // person -> "n,ts;…"
}

/** Copy the main table's recorded results and everyone's milestones. */
export async function saveHistory(env: Env): Promise<void> {
  const [r, m] = await env.DB.batch<{ id: string; s: string }>([
    env.DB.prepare(
      `SELECT person_id AS id, group_concat(x, ';') AS s FROM (
         SELECT person_id, period || ',' || pkey || ',' || place || ',' || value || ',' || field AS x FROM results
         WHERE league = (SELECT code_hash FROM invites WHERE is_public = 1 LIMIT 1) ORDER BY person_id, pkey DESC) GROUP BY person_id`,
    ),
    env.DB.prepare(`SELECT person_id AS id, group_concat(x, ';') AS s FROM (SELECT person_id, n || ',' || ts AS x FROM milestones ORDER BY person_id, n) GROUP BY person_id`),
  ]);
  const copy: Copy = { r: Object.fromEntries(r.results.map((x) => [x.id, x.s])), m: Object.fromEntries(m.results.map((x) => [x.id, x.s])) };
  await env.TABLE.put(HISTORY, JSON.stringify(copy));
}

export async function copiedHistory(env: Env, id: string, withResults: boolean) {
  const copy = await env.TABLE.get<Copy>(HISTORY, { type: 'json', cacheTtl: 300 });
  if (!copy) throw new Error('no copy of the history');
  const list = (o: Record<string, string>) => (Object.hasOwn(o, id) ? o[id].split(';').map((x) => x.split(',')) : []);
  const results: HistoryRow[] = withResults
    ? list(copy.r).slice(0, 400).map(([period, pkey, place, value, field]) => ({ period: period as HistoryRow['period'], pkey, place: +place, value: +value, field: +field }))
    : [];
  return { results, milestones: list(copy.m).map(([n, ts]) => ({ n: +n, ts: +ts })) };
}

export interface Message {
  kind: string;
  text: string;
  reply: string | null;
  person: string | null;
  at: number;
}

export const messageStatement = (env: Env, m: Message) =>
  env.DB.prepare('INSERT INTO messages (kind, body, reply_to, person_id, created_at) VALUES (?, ?, ?, ?, ?)').bind(m.kind, m.text, m.reply, m.person, m.at);

/** Keep a message until the database is back. False if too many are waiting already. */
export async function holdMessage(env: Env, m: Message): Promise<boolean> {
  if ((await env.TABLE.list({ prefix: MSG, limit: MAX_WAITING })).keys.length >= MAX_WAITING) return false;
  await env.TABLE.put(`${MSG}${m.at}-${crypto.randomUUID()}`, JSON.stringify(m), { expirationTtl: 90 * 86400 });
  return true;
}

/** Move waiting messages to the inbox. */
export async function deliverMessages(env: Env): Promise<void> {
  for (const { name } of (await env.TABLE.list({ prefix: MSG, limit: 10 })).keys) {
    const m = await env.TABLE.get<Message>(name, { type: 'json' });
    // The same message is never added twice, even if removing it from here fails once.
    if (m && !(await env.DB.prepare('SELECT 1 AS x FROM messages WHERE created_at = ? AND body = ?').bind(m.at, m.text).first())) await messageStatement(env, m).run();
    await env.TABLE.delete(name);
  }
}
