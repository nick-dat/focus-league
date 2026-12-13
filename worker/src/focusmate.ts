// Minimal Focusmate Public API client. Docs: https://apidocs.focusmate.com/

const BASE = 'https://api.focusmate.com/v1';

export class FocusmateError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export interface FmMe {
  userId: string;
  email?: string;
  name: string;
  totalSessionCount: number;
  timeZone: string;
  photoUrl?: string | null;
  memberSince?: string | null;
}

export interface FmUser {
  userId: string;
  name: string;
  totalSessionCount: number;
  timeZone?: string;
  isFavorite?: boolean;
}

export interface FmSessionUser {
  userId: string;
  role?: string | null;
  requestedAt?: string | null;
  joinedAt?: string | null;
  completed?: boolean;
  isFavorite?: boolean;
}

export interface FmSession {
  sessionId: string;
  sessionType: 'paired' | 'group';
  duration: number; // ms
  startTime: string;
  title: string | null;
  users: FmSessionUser[];
}

async function get<T>(path: string, apiKey: string): Promise<T> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(BASE + path, {
      headers: { 'X-API-KEY': apiKey, Accept: 'application/json' },
    });
    if (res.ok) return (await res.json()) as T;
    if (res.status === 429 && attempt === 0) {
      const wait = Math.min(Number(res.headers.get('retry-after') || 2), 5) * 1000;
      await new Promise((r) => setTimeout(r, wait));
      continue;
    }
    const text = await res.text().catch(() => '');
    throw new FocusmateError(res.status, `Focusmate ${res.status} on ${path.split('?')[0]}: ${text.slice(0, 200)}`);
  }
  throw new FocusmateError(429, 'Focusmate rate limit');
}

export async function getMe(apiKey: string): Promise<FmMe> {
  return (await get<{ user: FmMe }>('/me', apiKey)).user;
}

export async function getUser(apiKey: string, userId: string): Promise<FmUser> {
  return (await get<{ user: FmUser }>(`/users/${encodeURIComponent(userId)}`, apiKey)).user;
}

/** Sessions overlapping [startMs, endMs]. Range must be <= 1 year. */
export async function getSessions(apiKey: string, startMs: number, endMs: number): Promise<FmSession[]> {
  const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const q = `?start=${encodeURIComponent(iso(startMs))}&end=${encodeURIComponent(iso(endMs))}`;
  return (await get<{ sessions: FmSession[] }>('/sessions' + q, apiKey)).sessions ?? [];
}
