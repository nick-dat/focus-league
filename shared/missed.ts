// When a booked session disappears from Focusmate's API, what happened?
// The API leaves out cancelled sessions you never joined. If you don't join within the join window, Focusmate
// cancels the session (and rematches your partner), so a no-show can simply vanish.
//   gone BEFORE its start time            -> you cancelled it: not a miss
//   still listed at its start, gone after -> missed: never joined, then cancelled by Focusmate
//   vanished while nobody was watching    -> unsure (asked once)
export type VanishState = 'missed' | 'cancelled' | 'unsure';

const MIN = 60_000;

export function classify(start: number, lastSeen: number, firstAbsent: number): VanishState {
  if (firstAbsent <= start) return 'cancelled';
  if (lastSeen >= start - 2 * MIN) return 'missed';
  return 'unsure';
}
