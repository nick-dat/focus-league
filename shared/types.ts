// Shapes shared by the Worker API and the web app.

/** Compact session row used by the stats code:
 * [startMs, durationMin, completed(0|1), joinDelaySec|null, partnerId|null, title|null, requestedMs|null] */
export type SessionRow = [number, number, 0 | 1, number | null, string | null, string | null, number | null];

export type Period = 'today' | 'week' | 'month' | 'year' | 'all';

/** Why a row sits below the row above it when both have the same count. */
export type TieReason = 'first' | 'longer' | 'coin';

export interface BoardRow {
  id: string;
  name: string;
  value: number; // sessions in the period (all time: lifetime total)
  rank: number | null; // null = not on the board yet (0 in the period)
  prevRank: number | null; // rank 24h ago, null if unknown
  today: number | null; // sessions since local midnight, null if unknown
  partial: boolean; // tracking started after the period began
  tie: TieReason | null;
  counts: { today: number | null; week: number | null; month: number | null; year: number | null; all: number }; // every period at once
}

export interface BoardResponse {
  period: Period;
  periodStart: number;
  trackingSince: number | null; // set when counting started after the period began
  rows: BoardRow[];
  checkedAt: number | null; // last time the counts were refreshed
  pending: number; // people still being added to tracking
}

export interface LeagueInfo {
  ownerId: string;
  ownerName: string;
  ids: string[];
}

/** Server-side record of the site owner's vanished sessions. */
export interface WatchRow {
  id: string;
  start: number;
  duration: number;
  requested: number | null;
  partner: string | null;
  state: 'pending' | 'missed' | 'cancelled' | 'unsure';
}

export interface OwnerStats {
  days: { day: string; metrics: Record<string, number> }[];
  picks: { id: string; name: string; n: number }[];
  tracked: number;
  invites: number;
}

export interface HistoryRow {
  period: 'day' | 'week' | 'month';
  pkey: string;
  place: number;
  value: number;
  field: number;
}
