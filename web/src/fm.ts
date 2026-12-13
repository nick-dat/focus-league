// Your browser talks to Focusmate directly. The key is sent only in this request header, only to
// api.focusmate.com (the site's Content-Security-Policy blocks every other destination except this site's
// own /api, which never receives the key).

// Tests can point this at a local fake (scripts/mock-focusmate.mjs); production builds always use Focusmate.
const BASE: string = import.meta.env.VITE_FM_BASE || 'https://api.focusmate.com/v1';

export class FmError extends Error {
  constructor(public status: number) {
    super(`Focusmate ${status}`);
  }
}

export interface FmMe {
  userId: string;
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
}

export interface FmSessionUser {
  userId: string;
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

async function get<T>(path: string, key: string): Promise<T> {
  for (let attempt = 0; attempt < 3; attempt++) {
    let res: Response;
    try {
      res = await fetch(BASE + path, {
        headers: { 'X-API-KEY': key, Accept: 'application/json' },
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
      });
    } catch {
      throw new FmError(0); // offline or blocked
    }
    if (res.ok) return (await res.json()) as T;
    if (res.status === 429 && attempt < 2) {
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      continue;
    }
    throw new FmError(res.status);
  }
  throw new FmError(429);
}

export const fm = {
  me: async (key: string) => (await get<{ user: FmMe }>('/me', key)).user,
  user: async (key: string, id: string) => (await get<{ user: FmUser }>(`/users/${encodeURIComponent(id)}`, key)).user,
  /** Sessions overlapping [start, end]; the range must be at most one year. */
  sessions: async (key: string, start: number, end: number) => {
    const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
    const q = `?start=${encodeURIComponent(iso(start))}&end=${encodeURIComponent(iso(end))}`;
    return (await get<{ sessions: FmSession[] }>('/sessions' + q, key)).sessions ?? [];
  },
};
