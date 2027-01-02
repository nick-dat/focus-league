// Calls to OUR server. Nothing here ever carries your Focusmate key or your sessions: only public
// Focusmate ids, your time zone, invite codes and anonymous usage pings.
import type { BoardResponse, HistoryRow, LeagueInfo, OwnerStats, Period, WatchRow } from '../../shared/types';

export interface OwnerMessage {
  id: number;
  kind: 'idea' | 'remove' | 'other';
  body: string;
  reply_to: string | null;
  person_id: string | null;
  created_at: number;
  name: string | null;
  hidden: number;
}

export class ApiError extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    signal: AbortSignal.timeout(20_000), // a stuck connection must end, so the page can try again
    credentials: 'same-origin',
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers || {}) },
  });
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, typeof body.error === 'string' ? body.error : `http_${res.status}`);
  return body as T;
}

const send = <T>(method: string, path: string, body?: unknown) => call<T>(path, { method, body: JSON.stringify(body ?? {}) });

export const api = {
  // Sorted, so the order of the list doesn't reveal which id is yours.
  board: (ids: string[], period: Period, weekStart: number) =>
    send<BoardResponse>('POST', '/api/board', { ids: [...ids].sort(), period, weekStart }),
  league: (code: string) => (code === 'public' ? call<LeagueInfo>('/api/public') : send<LeagueInfo>('POST', '/api/league', { code })),
  history: (league: string, id: string) =>
    send<{ results: HistoryRow[]; milestones: { n: number; ts: number }[] }>('POST', '/api/history', { league, id }),
  createInvite: (ownerId: string, ownerName: string, ids: string[], tz: string, weekStart: number) =>
    send<{ code: string; manage: string | null }>('POST', '/api/invite', { ownerId, ownerName, ids, tz, weekStart }),
  updateInvite: (manage: string, ownerName: string, ids: string[], tz: string, weekStart: number) =>
    send<{ ok: true }>('PUT', '/api/invite', { manage, ownerName, ids, tz, weekStart }),
  deleteInvite: (manage: string | null) => send<{ ok: true }>('DELETE', '/api/invite', manage ? { manage } : {}),
  ping: (e: 'visit' | 'connect' | 'guest' | 'invite' | 'pick', id?: string) => send('POST', '/api/ping', { e, id }).catch(() => {}),
  owner: () => call<{ owner: boolean; id?: string; invite?: boolean }>('/api/owner'),
  ownerClaim: (token: string) => send<{ ok: true }>('POST', '/api/owner/claim', { token }),
  ownerLogout: () => send<{ ok: true }>('POST', '/api/owner/logout'),
  ownerWatch: () => call<{ rows: WatchRow[] }>('/api/owner/watch'),
  ownerResolve: (id: string, state: 'missed' | 'cancelled') => send('POST', '/api/owner/watch', { id, state }),
  ownerStats: () => call<OwnerStats>('/api/owner/stats'),
  contact: (kind: 'idea' | 'remove' | 'other', body: string, replyTo: string, personId: string | null) =>
    send<{ ok: true }>('POST', '/api/contact', { kind, body, replyTo, personId }),
  ownerMessages: () => call<{ messages: OwnerMessage[]; hidden: { id: string; name: string }[] }>('/api/owner/messages'),
  ownerHide: (id: string, hide: boolean) => send('POST', '/api/owner/hide', { id, hide }),
  ownerDeleteMessage: (id: number) => send('POST', '/api/owner/messages/delete', { id }),
};
