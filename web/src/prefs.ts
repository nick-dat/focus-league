// Preferences and league memberships, stored on this device. Invite codes and manage tokens are kept in the
// encrypted vault; plain preferences live in localStorage.
import type { LeagueInfo } from '../../shared/types';
import { getSecret, putSecret } from './vault';

export interface Prefs {
  weekStart: number; // 1 = Monday
  goalEnabled: boolean;
  goalTarget: number;
  goalDate: string;
  dailySessions: number;
  dailyMinutes: number;
}

const DEFAULTS: Prefs = { weekStart: 1, goalEnabled: false, goalTarget: 3000, goalDate: '2027-12-31', dailySessions: 4, dailyMinutes: 100 };

export function loadPrefs(): Prefs {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('fl.prefs') || '{}') };
  } catch {
    return { ...DEFAULTS };
  }
}

export function savePrefs(p: Prefs) {
  localStorage.setItem('fl.prefs', JSON.stringify(p));
}

/** A league opened through an invite link. */
export interface Joined {
  code: string;
  info: LeagueInfo;
  personId: string | null; // guests: who they play as
  asked?: boolean; // the guest already answered "who are you?" (picked someone or chose to look around)
}

/** Your own invite link (code + the manage token only this device holds; null for the site owner's link). */
export interface MyInvite {
  code: string;
  manage: string | null;
}

export const loadJoined = async () => (await getSecret<Joined[]>('joined')) ?? [];
export const saveJoined = (j: Joined[]) => putSecret('joined', j);
export const loadMyInvite = () => getSecret<MyInvite>('myInvite');
export const saveMyInvite = (i: MyInvite | null) => putSecret('myInvite', i);

/** "Nick (sometimes off cam)" -> "Nick": the part in brackets is a note, not a name. */
export function shortName(name: string): string {
  const s = name.replace(/\s*[([{].*?[)\]}]\s*/g, ' ').replace(/\s+/g, ' ').trim();
  return s || name.trim();
}

export const possessive = (name: string) => {
  const n = shortName(name);
  return n.endsWith('s') ? `${n}'` : `${n}'s`;
};
