// Personal goals, kept on this device: the monthly 5% challenge plus optional daily and weekly goals.
import { addDays, keyWeekday } from '../../shared/time';

export interface Goals {
  day: number | null; // your own daily goal (null = suggested)
  week: number | null; // your own weekly goal (null = suggested)
  month: number | null; // your own goal for THIS month (null = the 5% challenge)
  monthKey: string | null; // the month `month` and `accepted` belong to
  accepted: boolean; // accepted this month's challenge (or your edited goal)
}

const KEY = 'fl.goals';
const HIST = 'fl.goalHist'; // { 'YYYY-MM': target } for months you accepted or edited, to judge them later

export const MIN_MONTH = 30;

export function loadGoals(): Goals {
  try {
    return { day: null, week: null, month: null, monthKey: null, accepted: false, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return { day: null, week: null, month: null, monthKey: null, accepted: false };
  }
}

export function saveGoals(g: Goals, monthTarget: number) {
  localStorage.setItem(KEY, JSON.stringify(g));
  if (g.monthKey && g.accepted) {
    const h = goalHistory();
    h[g.monthKey] = monthTarget;
    localStorage.setItem(HIST, JSON.stringify(h));
  }
}

/** Forget the target saved for one month (going back to the 5% challenge). */
export function clearMonth(k: string) {
  const h = goalHistory();
  delete h[k];
  localStorage.setItem(HIST, JSON.stringify(h));
}

export function goalHistory(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(HIST) || '{}');
  } catch {
    return {};
  }
}

export const prevMonthKey = (k: string) => {
  const [y, mo] = k.split('-').map(Number);
  return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, '0')}`;
};

/** The 5% challenge: 5% more than the month before, and never under 30. */
export const challengeFor = (prev: number | undefined) => Math.max(MIN_MONTH, Math.ceil((prev ?? 0) * 1.05));

/** The target for any month: what you set or accepted for it, otherwise the 5% challenge. */
export function monthTargetFor(k: string, months: Map<string, number>, g: Goals): number {
  if (g.monthKey === k && g.month) return g.month;
  const h = goalHistory()[k];
  return h ?? challengeFor(months.get(prevMonthKey(k)));
}

/** Suggested daily and weekly goals follow from the monthly one (about 22 working days, 4.3 weeks a month). */
export const suggestedDay = (month: number) => Math.max(1, Math.ceil(month / 22));
export const suggestedWeek = (month: number) => Math.max(1, Math.ceil(month / 4.3));

export const weekKeyOf = (dayKey: string, weekStart: number) => addDays(dayKey, -((keyWeekday(dayKey) - weekStart + 7) % 7));
