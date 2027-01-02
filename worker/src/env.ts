export interface Env {
  DB: D1Database;
  /** The prepared copy of the table (see table.ts). */
  TABLE: KVNamespace;
  ASSETS: Fetcher;
  /** The site owner's own Focusmate key (encrypted Worker secret). Used only by the cron: public profile
   * lookups (GET /users/:id) and watching the owner's own sessions. Never stored in D1, never logged,
   * never sent to a browser. */
  FM_SERVICE_KEY?: string;
  RL_AUTH: RateLimit;
  RL_GUEST: RateLimit;
  RL_MEMBER: RateLimit;
  RL_PING: RateLimit;
}

export const MIN = 60_000;

export async function getMeta(env: Env, k: string): Promise<string | null> {
  const r = await env.DB.prepare('SELECT v FROM meta WHERE k = ?').bind(k).first<{ v: string }>();
  return r?.v ?? null;
}

export function setMeta(env: Env, k: string, v: string) {
  return env.DB.prepare('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').bind(k, v);
}
