import { useEffect, useMemo, useState } from 'preact/hooks';
import { MILESTONES } from '../../../shared/achievements';
import type { HistoryRow } from '../../../shared/types';
import { api } from '../api';
import type { Ctx, League } from '../main';
import { byDay, streaks } from '../stats';
import { addDays, dayKey, keyWeekday } from '../../../shared/time';
import { type Goals, clearMonth, loadGoals, monthTargetFor, prevMonthKey, saveGoals, suggestedDay, suggestedWeek, weekKeyOf } from '../goals';
import { ordinal, plural } from '../util';
import { loadMyInvite, possessive } from '../prefs';
import { useBoard } from './Board';
import { Icon, type IconName } from '../components/Badge';
import { type Outfit, Pet, SPECIES, STAGE_AT, type Species, WARDROBE, stageFor } from '../components/Pet';

interface Hist {
  league: League;
  rows: HistoryRow[];
}

interface Award {
  group: string;
  title: string;
  desc: string;
  done: boolean;
  when?: string; // date text when unlocked, if known
  progress?: [number, number];
  needsKey?: boolean;
  tier?: Tier;
  icon?: IconName;
  count?: number; // how many times you've earned it (repeatable ones)
  monthCount?: number; // …of which this month
}

type Tier = 'bronze' | 'silver' | 'gold';

const fmtDate = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtKey = (k: string) => (k.length === 7 ? new Date(k + '-01T12:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : fmtDate(Date.parse(k + 'T12:00:00Z')));
const periodText = (r: HistoryRow) =>
  r.period === 'day' ? fmtKey(r.pkey) : r.period === 'week' ? `week of ${fmtKey(r.pkey)}` : fmtKey(r.pkey);

export function AwardsPage({ ctx }: { ctx: Ctx }) {
  const m = ctx.member;
  const meId = m ? m.user.id : ctx.guest?.personId ?? null;
  // Shared leagues you're in, including your own invite-link league (the server records their results).
  const [myCode, setMyCode] = useState<string | null>(null);
  useEffect(() => {
    loadMyInvite().then((i) => setMyCode(i?.code ?? null));
  }, []);
  const shared: League[] = [
    ...ctx.joined
      .filter((j) => j.info.ids.includes(meId ?? ''))
      .map((j) => ({ key: j.code, title: `${possessive(j.info.ownerName)} league`, ids: j.info.ids, meId })),
    ...(m && myCode && !ctx.joined.some((j) => j.code === myCode)
      ? [{ key: myCode, title: 'Your league', ids: m.favorites, meId: m.user.id }]
      : []),
  ];
  const [hist, setHist] = useState<Hist[]>([]);
  const [miles, setMiles] = useState<{ n: number; ts: number }[]>([]);
  const [showAll, setShowAll] = useState(false);
  const allBoard = useBoard(ctx, shared[0] ?? ctx.leagues[0], 'all').board;
  const meRow = allBoard?.rows.find((r) => r.id === meId);
  const total = m ? m.user.totalCount : meRow?.value ?? 0;
  const name = m ? m.user.name : meRow?.name ?? '';

  useEffect(() => {
    if (!meId) return;
    Promise.all(shared.map((l) => api.history(l.key, meId).then((h) => ({ league: l, rows: h.results, miles: h.milestones }))))
      .then((list) => {
        setHist(list.map(({ league, rows }) => ({ league, rows })));
        setMiles(list[0]?.miles ?? []);
      })
      .catch(() => {});
    if (!shared.length) api.history('none', meId).then((h) => setMiles(h.milestones)).catch(() => {});
  }, [meId, shared.map((l) => l.key).join(',')]);

  const rows = hist.flatMap((h) => h.rows.map((r) => ({ ...r, league: h.league.title })));
  const wins = (p: HistoryRow['period']) => rows.filter((r) => r.period === p && r.place === 1);
  const podiums = rows.filter((r) => r.place <= 3);

  // Exact milestone dates from your own sessions (with a key); otherwise when we saw the public count cross it.
  const milestoneDate = useMemo(() => {
    const out = new Map<number, string>();
    if (m) {
      const done = m.sessions.filter((s) => s.completed);
      const offset = m.user.totalCount - done.length; // sessions Focusmate counts that the session list doesn't show
      for (const n of MILESTONES) {
        const i = n - offset - 1;
        if (i >= 0 && i < done.length) out.set(n, fmtDate(done[i].start));
      }
    }
    for (const x of miles) if (!out.has(x.n)) out.set(x.n, fmtDate(x.ts));
    return out;
  }, [m, miles]);

  // Sessions per day, week and month: from your sessions (with a key) and from recorded results (public counts).
  const totals = useMemo(() => {
    const days = new Map<string, number>();
    const weeks = new Map<string, number>();
    const months = new Map<string, number>();
    if (m) {
      for (const [k, d] of byDay(m.sessions)) {
        days.set(k, d.sessions);
        const wk = weekKeyOf(k, ctx.prefs.weekStart);
        weeks.set(wk, (weeks.get(wk) ?? 0) + d.sessions);
        months.set(k.slice(0, 7), (months.get(k.slice(0, 7)) ?? 0) + d.sessions);
      }
    }
    for (const r of rows) {
      const map = r.period === 'day' ? days : r.period === 'week' ? weeks : months;
      map.set(r.pkey, Math.max(map.get(r.pkey) ?? 0, r.value));
    }
    return { days, weeks, months };
  }, [m, rows.length, ctx.prefs.weekStart]);
  const [goals, setGoals] = useState<Goals>(loadGoals);
  const todayKey = dayKey(Date.now(), ctx.tz);
  const nowMonthKey = todayKey.slice(0, 7);
  const monthTarget = monthTargetFor(nowMonthKey, totals.months, goals);
  const dayTarget = goals.day ?? suggestedDay(monthTarget);
  const weekTarget = goals.week ?? suggestedWeek(monthTarget);
  // Where you are now: from your sessions with a key, otherwise from the live table's public counts.
  const now = m
    ? { day: totals.days.get(todayKey) ?? 0, week: totals.weeks.get(weekKeyOf(todayKey, ctx.prefs.weekStart)) ?? 0, month: totals.months.get(nowMonthKey) ?? 0 }
    : { day: meRow?.counts?.today ?? 0, week: meRow?.counts?.week ?? 0, month: meRow?.counts?.month ?? 0 };

  const awards: Award[] = useMemo(() => {
    const list: Award[] = [];
    const nowMonth = dayKey(Date.now(), ctx.tz).slice(0, 7);
    const add = (group: string, title: string, desc: string, tier: Tier, icon: IconName, done: boolean, extra: Partial<Award> = {}) =>
      list.push({ group, title, desc, tier, icon, done, ...extra });
    const firstOf = (xs: HistoryRow[]) => {
      const f = [...xs].sort((a, b) => (a.pkey < b.pkey ? -1 : 1))[0];
      return f ? `first: ${periodText(f)}` : undefined;
    };

    // Sessions: a gentle start, a long road.
    for (const n of MILESTONES)
      add('Sessions', `${n.toLocaleString()} sessions`, 'Lifetime Focusmate sessions', n <= 250 ? 'bronze' : n <= 2000 ? 'silver' : 'gold', 'target', total >= n, {
        when: total >= n ? milestoneDate.get(n) ?? 'before tracking began' : undefined,
        progress: [Math.min(total, n), n],
      });

    // Titles: places on shared tables, recorded after each day, week and month.
    const at = (p: HistoryRow['period'] | null, place: number) => rows.filter((r) => (p ? r.period === p : true) && r.place <= place);
    const reps = (xs: HistoryRow[]) => ({ count: xs.length, monthCount: xs.filter((r) => r.pkey.startsWith(nowMonth)).length });
    const dayWins = wins('day').length;
    const weekKeys = wins('week').map((r) => r.pkey).sort();
    const backToBack = weekKeys.some((k, i) => i > 0 && Date.parse(k) - Date.parse(weekKeys[i - 1]) === 7 * 86400000);
    add('Titles', 'Top ten', 'Finish in the top 10 of a day, week or month', 'bronze', 'medal', at(null, 10).length > 0, { when: firstOf(at(null, 10)), ...reps(at(null, 10)) });
    add('Titles', 'On the podium', 'Finish in the top 3 of a day, week or month', 'bronze', 'medal', podiums.length > 0, { when: firstOf(podiums), ...reps(podiums) });
    add('Titles', 'Top ten week', 'Finish in the top 10 of a week', 'bronze', 'medal', at('week', 10).length > 0, { when: firstOf(at('week', 10)), ...reps(at('week', 10)) });
    add('Titles', 'Top ten month', 'Finish in the top 10 of a month', 'bronze', 'medal', at('month', 10).length > 0, { when: firstOf(at('month', 10)), ...reps(at('month', 10)) });
    add('Titles', 'Podium regular', 'Finish in the top 3 five times', 'silver', 'medal', podiums.length >= 5, { progress: [Math.min(podiums.length, 5), 5] });
    add('Titles', 'Podium legend', 'Finish in the top 3 twenty-five times', 'gold', 'medal', podiums.length >= 25, { progress: [Math.min(podiums.length, 25), 25] });
    add('Titles', 'Day winner', 'Finish first on a day', 'silver', 'trophy', dayWins > 0, { when: firstOf(wins('day')), progress: [Math.min(dayWins, 1), 1], ...reps(wins('day')) });
    add('Titles', 'Hat-trick', 'Win 3 days', 'silver', 'trophy', dayWins >= 3, { progress: [Math.min(dayWins, 3), 3] });
    add('Titles', 'Week podium', 'Finish in the top 3 of a week', 'silver', 'medal', at('week', 3).length > 0, { when: firstOf(at('week', 3)), ...reps(at('week', 3)) });
    add('Titles', 'Month podium', 'Finish in the top 3 of a month', 'silver', 'medal', at('month', 3).length > 0, { when: firstOf(at('month', 3)), ...reps(at('month', 3)) });
    add('Titles', 'Ten days on top', 'Win 10 days', 'gold', 'trophy', dayWins >= 10, { progress: [Math.min(dayWins, 10), 10] });
    add('Titles', 'Week winner', 'Finish first in a week', 'gold', 'trophy', wins('week').length > 0, { when: firstOf(wins('week')), ...reps(wins('week')) });
    add('Titles', 'Back to back', 'Win two weeks in a row', 'gold', 'trophy', backToBack);
    add('Titles', 'Month winner', 'Finish first in a month', 'gold', 'trophy', wins('month').length > 0, { when: firstOf(wins('month')), ...reps(wins('month')) });

    // Big days, weeks and months: from your sessions (with a key) or from recorded results (public counts).
    // Each one can be earned again and again, so it shows how many times, and how many this month.
    const { days: dayVals, weeks: weekVals, months: monthVals } = totals;
    const inMonth = (k: string) => k.startsWith(nowMonth);
    const big = (title: string, desc: string, tier: Tier, map: Map<string, number>, need: number) => {
      const hits = [...map].filter(([, v]) => v >= need);
      const best = Math.max(0, ...map.values());
      add('Big days', title, desc, tier, 'bolt', hits.length > 0, {
        progress: [Math.min(best, need), need],
        count: hits.length,
        monthCount: hits.filter(([k]) => inMonth(k)).length,
      });
    };
    big('Double', '2 sessions in one day', 'bronze', dayVals, 2);
    big('Four-session day', '4 sessions in one day', 'bronze', dayVals, 4);
    big('Six-session day', '6 sessions in one day', 'silver', dayVals, 6);
    big('Eight-session day', '8 sessions in one day', 'silver', dayVals, 8);
    big('Twelve-session day', '12 sessions in one day', 'gold', dayVals, 12);
    big('Steady week', '5 sessions in one week', 'bronze', weekVals, 5);
    big('Busy week', '10 sessions in one week', 'bronze', weekVals, 10);
    big('Strong week', '15 sessions in one week', 'silver', weekVals, 15);
    big('Marathon week', '25 sessions in one week', 'gold', weekVals, 25);
    big('Big month', '40 sessions in one month', 'silver', monthVals, 40);
    big('Monster month', '80 sessions in one month', 'gold', monthVals, 80);

    // Goals: hitting your own daily and weekly goals, and the monthly challenge. Earned again and again.
    const hitDays = [...dayVals].filter(([, v]) => v >= dayTarget);
    const hitWeeks = [...weekVals].filter(([, v]) => v >= weekTarget);
    const hitMonths = [...monthVals].filter(([k, v]) => v >= monthTargetFor(k, monthVals, goals));
    const goal = (title: string, desc: string, tier: Tier, icon: IconName, hits: [string, number][]) =>
      add('Goals', title, desc, tier, icon, hits.length > 0, { count: hits.length, monthCount: hits.filter(([k]) => inMonth(k)).length });
    goal('Daily goal', `Hit your daily goal (${dayTarget} sessions)`, 'bronze', 'calendar', hitDays);
    goal('Weekly goal', `Hit your weekly goal (${weekTarget} sessions)`, 'silver', 'calendar', hitWeeks);
    goal('Monthly challenge', 'Beat your monthly challenge', 'gold', 'trophy', hitMonths);

    // Habits need your sessions, so they need your key.
    if (m) {
      const st = streaks(m.sessions, m.settings);
      const rec = st.daily.record;
      for (const [n, tier] of [
        [3, 'bronze'],
        [7, 'bronze'],
        [14, 'silver'],
        [30, 'silver'],
        [100, 'gold'],
      ] as const)
        add('Habits', `${n}-day streak`, `Sessions ${n} days running (weekends never break it)`, tier, 'flame', rec >= n, { progress: [Math.min(rec, n), n] });
      add('Habits', '4-week streak', 'At least one session every week for 4 weeks', 'bronze', 'calendar', st.weekly >= 4, { progress: [Math.min(st.weekly, 4), 4] });
      add('Habits', '12-week streak', 'At least one session every week for 12 weeks', 'silver', 'calendar', st.weekly >= 12, { progress: [Math.min(st.weekly, 12), 12] });
      const done = m.sessions.filter((s) => s.completed);
      const early = done.filter((s) => s.hour < 7);
      const late = done.filter((s) => s.hour >= 22);
      add('Habits', 'Early bird', 'Start a session before 7:00', 'bronze', 'sun', early.length > 0, { count: early.length, monthCount: early.filter((s) => inMonth(s.day)).length });
      add('Habits', 'Night owl', 'Start a session at 22:00 or later', 'bronze', 'moon', late.length > 0, { count: late.length, monthCount: late.filter((s) => inMonth(s.day)).length });
      const weeksC = new Map<string, { done: number; missed: number }>();
      const monthsC = new Map<string, { done: number; missed: number }>();
      for (const s of m.sessions) {
        const wk = addDays(s.day, -((keyWeekday(s.day) - m.settings.weekStart + 7) % 7));
        for (const [map, k] of [
          [weeksC, wk],
          [monthsC, s.day.slice(0, 7)],
        ] as const) {
          const v = map.get(k) ?? { done: 0, missed: 0 };
          if (s.completed) v.done++;
          if (s.missed) v.missed++;
          map.set(k, v);
        }
      }
      const thisWeek = addDays(dayKey(Date.now(), m.settings.tz), -((keyWeekday(dayKey(Date.now(), m.settings.tz)) - m.settings.weekStart + 7) % 7));
      const thisMonth = dayKey(Date.now(), m.settings.tz).slice(0, 7);
      const cleanW = [...weeksC].filter(([k, v]) => k < thisWeek && v.done >= 5 && v.missed === 0);
      const cleanM = [...monthsC].filter(([k, v]) => k < thisMonth && v.done >= 20 && v.missed === 0);
      add('Habits', 'Clean week', 'A week with 5+ sessions and no missed ones', 'silver', 'shield', cleanW.length > 0, { count: cleanW.length, monthCount: cleanW.filter(([k]) => inMonth(k)).length });
      add('Habits', 'Clean month', 'A month with 20+ sessions and no missed ones', 'gold', 'shield', cleanM.length > 0, { count: cleanM.length });
    } else {
      for (const [t, d] of [
        ['Streaks', 'Days and weeks in a row'],
        ['Early bird & night owl', 'Sessions at the edges of the day'],
        ['Clean weeks & months', 'No missed sessions'],
      ])
        add('Habits', t, d, 'bronze', 'key', false, { needsKey: true });
    }
    return list;
  }, [total, milestoneDate, rows.length, m, totals, goals, dayTarget, weekTarget]);

  const timeline = useMemo(() => {
    const ev: { sort: string; place?: number; text: string; when: string; sub: string }[] = [];
    for (const r of podiums)
      ev.push({
        sort: r.pkey,
        place: r.place,
        text: r.place === 1 ? `Won the ${r.period}` : `${r.place}${ordinal(r.place)} place, ${r.period}`,
        when: periodText(r),
        sub: `${plural(r.value, 'session')} · ${r.league} · ${r.field} ranked`,
      });
    for (const n of MILESTONES) {
      const d = milestoneDate.get(n);
      if (total >= n && d) ev.push({ sort: new Date(Date.parse(d)).toISOString().slice(0, 10), text: `Reached ${n.toLocaleString()} sessions`, when: d, sub: 'Milestone' });
    }
    return ev.sort((a, b) => (a.sort < b.sort ? 1 : -1));
  }, [rows.length, milestoneDate, total]);

  if (!meId)
    return (
      <div>
        <h1>Achievements</h1>
        <p class="lede">
          <a href="#/settings">Pick yourself</a> first.
        </p>
      </div>
    );

  const unlocked = awards.filter((a) => a.done).length;
  const countable = awards.filter((a) => !a.needsKey).length;
  const groups = [...new Set(awards.map((a) => a.group))];
  const best = rows.length ? Math.min(...rows.map((r) => r.place)) : null;

  return (
    <div>
      <div class="label">Trophy case · {name}</div>
      <h1>Achievements</h1>
      <div class="figures" style={{ marginTop: 18 }}>
        <div>
          <div class="label">Titles</div>
          <div class="n">{wins('day').length + wins('week').length + wins('month').length}</div>
          <div class="d">
            {plural(wins('day').length, 'day')} · {plural(wins('week').length, 'week')} · {plural(wins('month').length, 'month')}
          </div>
        </div>
        <div>
          <div class="label">Podiums</div>
          <div class="n">{podiums.length}</div>
          <div class="d">top-3 finishes</div>
        </div>
        <div>
          <div class="label">Best finish</div>
          <div class="n">{best ? `${best}${ordinal(best)}` : '–'}</div>
          <div class="d">{rows.length ? `in ${rows.length} ranked ${rows.length === 1 ? 'finish' : 'finishes'}` : 'no finished periods yet'}</div>
        </div>
        <div>
          <div class="label">Unlocked</div>
          <div class="n">
            {unlocked}
            <small>of {countable}</small>
          </div>
          <div class="d">achievements</div>
        </div>
      </div>
      <Buddy unlocked={unlocked} owned={new Set(awards.filter((a) => a.done).map((a) => a.title))} />
      <GoalsCard
        goals={goals}
        setGoals={setGoals}
        now={now}
        targets={{ day: dayTarget, week: weekTarget, month: monthTarget }}
        months={totals.months}
        monthKey={nowMonthKey}
        todayKey={todayKey}
      />

      {!shared.length && (
        <div class="note" style={{ marginTop: 18 }}>
          Titles are recorded in shared leagues: the main league and any league with an invite link. Your favorites league isn't stored on our
          server (that's the privacy promise), so make an invite link in Settings if you want its titles recorded.
        </div>
      )}

      <div class="section">
        <div class="section-head">
          <h2>Your history</h2>
          <span class="hint">Results are recorded after each day, week and month ends</span>
        </div>
        {timeline.length === 0 ? (
          <p class="muted" style={{ margin: 0 }}>
            Nothing yet. Finish in the top 3 of a day, week or month, or pass a milestone, and it appears here.
          </p>
        ) : (
          <>
            <ul class="timeline">
              {(showAll ? timeline : timeline.slice(0, 12)).map((e) => (
                <li>
                  <span class={`pl ${e.place === 1 ? 'gold' : ''}`}>{e.place ? `${e.place}${ordinal(e.place)}` : '★'}</span>
                  <span>
                    <b>{e.text}</b>
                    <div class="hint">{e.sub}</div>
                  </span>
                  <span class="when">{e.when}</span>
                </li>
              ))}
            </ul>
            {timeline.length > 12 && (
              <button class="btn quiet" style={{ marginTop: 10 }} onClick={() => setShowAll(!showAll)}>
                {showAll ? 'Show less' : `Show all ${timeline.length}`}
              </button>
            )}
          </>
        )}
      </div>

      {groups.map((g) => (
        <div class="section">
          <div class="section-head">
            <h2>{g}</h2>
            {g === 'Habits' && !m && (
              <a class="hint" href="#/settings">
                Add your key (optional) to unlock these
              </a>
            )}
          </div>
          <div class="awards">
            {awards
              .filter((a) => a.group === g)
              .map((a) => (
                <div class={`award ${a.done ? `on ${a.tier}` : 'off'}`}>
                  <div class="a-head">
                    <span class="a-icon">{a.icon && <Icon name={a.icon} />}</span>
                    <span class="a-tier">{a.done ? a.tier : 'locked'}</span>
                  </div>
                  <div class="t">{a.title}</div>
                  <div class="d">{a.desc}</div>
                  {a.done ? (
                    <div class="w">
                      {a.count != null && a.count >= 1 ? (
                        <>
                          <b class="times">×{a.count}</b> {a.monthCount ? `· ${a.monthCount} this month` : '· none yet this month'}
                        </>
                      ) : (
                        <>Unlocked · {a.when ?? 'earlier'}</>
                      )}
                    </div>
                  ) : a.needsKey ? (
                    <div class="w">Needs your Focusmate key</div>
                  ) : a.progress ? (
                    <>
                      <div class="bar">
                        <div style={{ width: `${Math.round((a.progress[0] / a.progress[1]) * 100)}%` }} />
                      </div>
                      <div class="w">
                        {a.progress[0].toLocaleString()} / {a.progress[1].toLocaleString()}
                      </div>
                    </>
                  ) : (
                    <div class="w">not yet</div>
                  )}
                </div>
              ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** The focus buddy: grows one stage at a time as you unlock achievements, and wears what you've earned.
 * Your choices are kept on this device. */
function Buddy({ unlocked, owned }: { unlocked: number; owned: Set<string> }) {
  // No buddy chosen yet: it's an egg, and you pick who hatches. You can change it later.
  const [species, setSpecies] = useState<Species | null>(() => {
    const v = localStorage.getItem('fl.pet');
    return v === 'fox' || v === 'owl' || v === 'sprout' ? v : null;
  });
  const [changing, setChanging] = useState(false);
  const [outfit, setOutfit] = useState<Outfit>(() => {
    try {
      return { hat: 'none', neck: 'none', face: 'none', ...JSON.parse(localStorage.getItem('fl.outfit') || '{}') };
    } catch {
      return { hat: 'none', neck: 'none', face: 'none' };
    }
  });
  // Test builds only: preview any stage (fl.petStage) to check every drawing.
  const forced = import.meta.env.MODE === 'test' ? localStorage.getItem('fl.petStage') : null;
  const stage = forced != null ? Number(forced) : stageFor(unlocked);
  const info = SPECIES.find((x) => x.id === (species ?? 'fox')) ?? SPECIES[0];
  const next = STAGE_AT[stage + 1];
  const prev = STAGE_AT[stage];
  const has = (id: string) => forced != null || WARDROBE.some((w) => w.id === id && owned.has(w.unlock));
  // Only wear what you own (an item can't stay on if the achievement isn't there, e.g. on another device).
  const worn: Outfit = {
    hat: outfit.hat !== 'none' && has(outfit.hat) ? outfit.hat : 'none',
    neck: outfit.neck !== 'none' && has(outfit.neck) ? outfit.neck : 'none',
    face: outfit.face !== 'none' && has(outfit.face) ? outfit.face : 'none',
  };
  const pick = (id: Species) => {
    localStorage.setItem('fl.pet', id);
    setSpecies(id);
    setChanging(false);
  };
  const wear = (slot: keyof Outfit, id: string) =>
    setOutfit((cur) => {
      const o = { ...cur, [slot]: cur[slot] === id ? 'none' : id } as Outfit;
      localStorage.setItem('fl.outfit', JSON.stringify(o));
      return o;
    });
  const ownedCount = WARDROBE.filter((w) => owned.has(w.unlock)).length;
  const picker = (
    <div class="buddy-pick" role="radiogroup" aria-label="Choose your buddy">
      {SPECIES.map((x) => (
        <button role="radio" aria-checked={x.id === species} class={x.id === species ? 'on' : ''} onClick={() => pick(x.id)}>
          <Pet species={x.id} stage={Math.max(1, stage)} outfit={worn} size={52} />
          <span>{x.name}</span>
        </button>
      ))}
    </div>
  );

  if (!species)
    return (
      <div class="buddy">
        <div class="buddy-pet">
          <Pet species={null} stage={0} size={160} />
        </div>
        <div class="buddy-body">
          <div class="label">Your focus buddy</div>
          <div class="buddy-name">Who will hatch from your egg?</div>
          <div class="hint">
            Pick one. It grows as you unlock achievements ({unlocked} so far), and wears what you earn. You can change it any time.
          </div>
          {picker}
        </div>
      </div>
    );

  return (
    <div class="buddy">
      <div class="buddy-pet">
        <Pet species={species} stage={stage} outfit={worn} size={160} />
      </div>
      <div class="buddy-body">
        <div class="label">Your focus buddy</div>
        <div class="buddy-name">
          {info.stages[stage]} <span class="muted">· level {stage + 1} of {STAGE_AT.length}</span>
        </div>
        {next != null ? (
          <>
            <div class="bar">
              <div style={{ width: `${Math.max(0, Math.min(100, Math.round(((unlocked - prev) / (next - prev)) * 100)))}%` }} />
            </div>
            <div class="hint">
              {Math.max(0, next - unlocked)} more {next - unlocked === 1 ? 'achievement' : 'achievements'} to grow into a {info.stages[stage + 1].toLowerCase()}
            </div>
          </>
        ) : (
          <div class="hint">Fully grown. A true legend.</div>
        )}
        {changing ? (
          picker
        ) : (
          <button class="linkish" style={{ alignSelf: 'flex-start' }} onClick={() => setChanging(true)}>
            Change buddy
          </button>
        )}
        <div class="wardrobe">
          <div class="label">
            Wardrobe · {ownedCount} of {WARDROBE.length} earned
          </div>
          <div class="wardrobe-items">
            {WARDROBE.map((w) => {
              const own = owned.has(w.unlock);
              const on = worn[w.slot] === w.id;
              return (
                <button
                  class={`ward ${own ? '' : 'locked'} ${on ? 'on' : ''}`}
                  disabled={!own}
                  aria-pressed={on}
                  onClick={() => wear(w.slot, w.id)}
                  title={own ? (on ? 'Take off' : 'Wear') : `Unlock with "${w.unlock}"`}
                >
                  <span class="nm">{w.name}</span>
                  <span class="un">{own ? (on ? 'Wearing' : 'Tap to wear') : w.unlock}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

const monthName = (k: string, style: 'long' | 'short' = 'long') => new Date(k + '-15T12:00:00Z').toLocaleDateString('en-GB', { month: style });

/** Goals: the monthly 5% challenge (accept it or set your own), plus daily and weekly goals. */
function GoalsCard({
  goals,
  setGoals,
  now,
  targets,
  months,
  monthKey,
  todayKey,
}: {
  goals: Goals;
  setGoals: (g: Goals) => void;
  now: { day: number; week: number; month: number };
  targets: { day: number; week: number; month: number };
  months: Map<string, number>;
  monthKey: string;
  todayKey: string;
}) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ day: String(targets.day), week: String(targets.week), month: String(targets.month) });
  const prev = months.get(prevMonthKey(monthKey));
  const custom = goals.monthKey === monthKey && goals.month != null;
  const accepted = goals.monthKey === monthKey && goals.accepted;
  const [y, mo, d] = todayKey.split('-').map(Number);
  const daysLeft = new Date(Date.UTC(y, mo, 0)).getUTCDate() - d + 1;
  const left = Math.max(0, targets.month - now.month);
  const won = now.month >= targets.month;

  const accept = () => {
    const g = { ...goals, monthKey, accepted: true, month: custom ? goals.month : null };
    saveGoals(g, targets.month);
    setGoals(g);
  };
  const save = (e: Event) => {
    e.preventDefault();
    const n = (v: string) => (/^\d+$/.test(v.trim()) && Number(v) > 0 ? Math.min(2000, Number(v)) : null);
    const month = n(form.month) ?? targets.month;
    const g: Goals = { day: n(form.day), week: n(form.week), month, monthKey, accepted: true };
    saveGoals(g, month);
    setGoals(g);
    setEditing(false);
  };
  const reset = () => {
    clearMonth(monthKey);
    const g: Goals = { day: null, week: null, month: null, monthKey, accepted: false };
    saveGoals(g, targets.month);
    setGoals(g);
    setEditing(false);
  };

  // Past months you can be judged on (the month before is needed for the 5% challenge).
  const past: { k: string; won: boolean }[] = [];
  for (let k = prevMonthKey(monthKey), i = 0; i < 6; k = prevMonthKey(k), i++) {
    const v = months.get(k);
    if (v == null) continue;
    past.unshift({ k, won: v >= monthTargetFor(k, months, goals) });
  }

  const row = (label: string, have: number, need: number) => (
    <div class="g-row">
      <span class="k">{label}</span>
      <div class="bar">
        <div style={{ width: `${Math.min(100, Math.round((have / need) * 100))}%` }} />
      </div>
      <span class="v">
        {have.toLocaleString()} / {need.toLocaleString()}
        {have >= need ? ' ✓' : ''}
      </span>
    </div>
  );

  return (
    <div class={`challenge ${won ? 'won' : ''}`}>
      <div class="ch-top">
        <span class="label">
          {monthName(monthKey)} · {custom ? 'your goal' : '5% challenge'}
        </span>
        <span class="pc-pill">{won ? 'Done!' : `${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left`}</span>
      </div>
      <div class="ch-main">
        <span class="ch-num">{now.month.toLocaleString()}</span>
        <span class="ch-of">/ {targets.month.toLocaleString()} sessions</span>
      </div>
      <div class="bar">
        <div style={{ width: `${Math.min(100, Math.round((now.month / targets.month) * 100))}%` }} />
      </div>
      <div class="hint">
        {won
          ? "You did it. Every extra session now is a bonus."
          : `${left.toLocaleString()} to go, about ${Math.ceil(left / daysLeft)} a day. `}
        {!won && !custom && (prev ? `That's 5% more than ${monthName(prevMonthKey(monthKey))} (${prev.toLocaleString()}).` : 'Starting goal: 30 sessions.')}
      </div>

      {!editing && (
        <div class="g-actions">
          {accepted ? (
            <span class="tag ok">Challenge accepted ✓</span>
          ) : (
            <button class="btn signal" onClick={accept}>
              Accept the challenge
            </button>
          )}
          <button
            class="btn quiet"
            onClick={() => {
              setForm({ day: String(targets.day), week: String(targets.week), month: String(targets.month) });
              setEditing(true);
            }}
          >
            Set my own goals
          </button>
        </div>
      )}

      {editing && (
        <form class="g-form" onSubmit={save}>
          <div class="row">
            <div class="field">
              <label for="g-d">Daily goal</label>
              <input id="g-d" class="input" inputMode="numeric" value={form.day} onInput={(e) => { const v = (e.target as HTMLInputElement).value; setForm((cur) => ({ ...cur, day: v })); }} />
            </div>
            <div class="field">
              <label for="g-w">Weekly goal</label>
              <input id="g-w" class="input" inputMode="numeric" value={form.week} onInput={(e) => { const v = (e.target as HTMLInputElement).value; setForm((cur) => ({ ...cur, week: v })); }} />
            </div>
            <div class="field">
              <label for="g-m">{monthName(monthKey)} goal</label>
              <input id="g-m" class="input" inputMode="numeric" value={form.month} onInput={(e) => { const v = (e.target as HTMLInputElement).value; setForm((cur) => ({ ...cur, month: v })); }} />
            </div>
          </div>
          <div class="g-actions">
            <button class="btn solid" type="submit">
              Save and accept
            </button>
            <button class="btn quiet" type="button" onClick={() => setEditing(false)}>
              Cancel
            </button>
            <button class="linkish" type="button" onClick={reset}>
              Back to the 5% challenge
            </button>
          </div>
        </form>
      )}

      <div class="g-rows">
        {row('Today', now.day, targets.day)}
        {row('This week', now.week, targets.week)}
      </div>
      <div class="hint">Hitting your goals counts as achievements, grows your buddy and unlocks wardrobe items.</div>

      {past.length > 0 && (
        <div class="ch-past" aria-label="Past months">
          {past.map((p) => (
            <span class={p.won ? 'won' : ''} title={p.won ? 'Challenge won' : 'Missed'}>
              {monthName(p.k, 'short')} {p.won ? '✓' : '–'}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
