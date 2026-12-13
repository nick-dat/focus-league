import { useEffect, useMemo, useState } from 'preact/hooks';
import { MILESTONES } from '../../../shared/achievements';
import type { HistoryRow } from '../../../shared/types';
import { api } from '../api';
import type { Ctx, League } from '../main';
import { byDay, streaks } from '../stats';
import { ordinal, plural } from '../util';
import { loadMyInvite, possessive } from '../prefs';
import { useBoard } from './Board';
import { Icon, type IconName } from '../components/Badge';
import { Pet, SPECIES, STAGE_AT, type Species, stageFor } from '../components/Pet';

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
}

type Tier = 'bronze' | 'silver' | 'gold';

/** Tier and icon for each achievement: bronze to start, silver for real effort, gold for the rare ones. */
function decorate(a: Award): Award {
  const n = Number(a.title.replace(/[^0-9]/g, ''));
  const byTitle: Record<string, [Tier, IconName]> = {
    'Day winner': ['bronze', 'trophy'],
    'Hat-trick': ['silver', 'trophy'],
    'Ten days on top': ['gold', 'trophy'],
    'Week winner': ['silver', 'trophy'],
    'Back to back': ['gold', 'trophy'],
    'Month winner': ['gold', 'trophy'],
    'On the podium': ['bronze', 'medal'],
    'Four-session day': ['bronze', 'bolt'],
    'Eight-session day': ['silver', 'bolt'],
    'Twelve-session day': ['gold', 'bolt'],
    'Marathon week': ['gold', 'bolt'],
    '7-day streak': ['bronze', 'flame'],
    '30-day streak': ['silver', 'flame'],
    '100-day streak': ['gold', 'flame'],
    '12-week streak': ['silver', 'calendar'],
    'Early bird': ['bronze', 'sun'],
    'Night owl': ['bronze', 'moon'],
    'Clean month': ['gold', 'shield'],
    Streaks: ['silver', 'flame'],
    'Early bird & night owl': ['bronze', 'sun'],
  };
  if (a.group === 'Sessions') return { ...a, tier: n >= 3000 ? 'gold' : n >= 1000 ? 'silver' : 'bronze', icon: 'target' };
  const [tier, icon] = byTitle[a.title] ?? ['bronze', 'medal'];
  return { ...a, tier, icon: a.needsKey ? 'key' : icon };
}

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

  const awards: Award[] = useMemo(() => {
    const list: Award[] = [];
    for (const n of MILESTONES)
      list.push({
        group: 'Sessions',
        title: `${n.toLocaleString()} sessions`,
        desc: 'Lifetime Focusmate sessions',
        done: total >= n,
        when: total >= n ? milestoneDate.get(n) ?? 'before tracking began' : undefined,
        progress: [Math.min(total, n), n],
      });

    const firstWin = (p: HistoryRow['period']) => {
      const w = wins(p);
      const first = [...w].sort((a, b) => (a.pkey < b.pkey ? -1 : 1))[0];
      return first ? `first: ${periodText(first)}` : undefined;
    };
    const dayWins = wins('day').length;
    const weekKeys = wins('week').map((r) => r.pkey).sort();
    const backToBack = weekKeys.some((k, i) => i > 0 && Date.parse(k) - Date.parse(weekKeys[i - 1]) === 7 * 86400000);
    list.push(
      { group: 'Titles', title: 'Day winner', desc: 'Finish first on a day', done: dayWins > 0, when: firstWin('day'), progress: [Math.min(dayWins, 1), 1] },
      { group: 'Titles', title: 'Hat-trick', desc: 'Win 3 days', done: dayWins >= 3, progress: [Math.min(dayWins, 3), 3] },
      { group: 'Titles', title: 'Ten days on top', desc: 'Win 10 days', done: dayWins >= 10, progress: [Math.min(dayWins, 10), 10] },
      { group: 'Titles', title: 'Week winner', desc: 'Finish first in a week', done: wins('week').length > 0, when: firstWin('week') },
      { group: 'Titles', title: 'Back to back', desc: 'Win two weeks in a row', done: backToBack },
      { group: 'Titles', title: 'Month winner', desc: 'Finish first in a month', done: wins('month').length > 0, when: firstWin('month') },
      { group: 'Titles', title: 'On the podium', desc: 'Finish top 3 on a day, week or month', done: podiums.length > 0, when: podiums.length ? `first: ${periodText([...podiums].sort((a, b) => (a.pkey < b.pkey ? -1 : 1))[0])}` : undefined },
    );

    // Big days and weeks: from your sessions (with a key) or from recorded results (public counts).
    const dayMax = m ? Math.max(0, ...[...byDay(m.sessions).values()].map((d) => d.sessions)) : Math.max(0, ...rows.filter((r) => r.period === 'day').map((r) => r.value));
    const weekMax = Math.max(0, ...rows.filter((r) => r.period === 'week').map((r) => r.value));
    for (const [n, t] of [
      [4, 'Four-session day'],
      [8, 'Eight-session day'],
      [12, 'Twelve-session day'],
    ] as const)
      list.push({ group: 'Big days', title: t, desc: `${n} sessions in one day`, done: dayMax >= n, progress: [Math.min(dayMax, n), n] });
    list.push({ group: 'Big days', title: 'Marathon week', desc: '25 sessions in one week', done: weekMax >= 25, progress: [Math.min(weekMax, 25), 25] });

    // Habits need your sessions, so they need a key.
    if (m) {
      const st = streaks(m.sessions, m.settings);
      const rec = st.daily.record;
      for (const n of [7, 30, 100])
        list.push({ group: 'Habits', title: `${n}-day streak`, desc: `Sessions ${n} days running (weekends never break it)`, done: rec >= n, progress: [Math.min(rec, n), n] });
      list.push({ group: 'Habits', title: '12-week streak', desc: 'At least one session every week for 12 weeks', done: st.weekly >= 12, progress: [Math.min(st.weekly, 12), 12] });
      const hours = m.sessions.filter((s) => s.completed).map((s) => s.hour);
      list.push(
        { group: 'Habits', title: 'Early bird', desc: 'Start a session before 7:00', done: hours.some((h) => h < 7) },
        { group: 'Habits', title: 'Night owl', desc: 'Start a session at 22:00 or later', done: hours.some((h) => h >= 22) },
      );
      const months = new Map<string, { done: number; missed: number }>();
      for (const s of m.sessions) {
        const k = s.day.slice(0, 7);
        const v = months.get(k) ?? { done: 0, missed: 0 };
        if (s.completed) v.done++;
        if (s.missed) v.missed++;
        months.set(k, v);
      }
      const thisMonth = new Date().toISOString().slice(0, 7);
      const clean = [...months].some(([k, v]) => k < thisMonth && v.done >= 20 && v.missed === 0);
      list.push({ group: 'Habits', title: 'Clean month', desc: 'A month with 20+ sessions and no missed ones', done: clean });
    } else {
      for (const [t, d] of [
        ['Streaks', 'Daily and weekly streaks'],
        ['Early bird & night owl', 'Sessions at the edges of the day'],
        ['Clean month', 'A month with no missed sessions'],
      ])
        list.push({ group: 'Habits', title: t, desc: d, done: false, needsKey: true });
    }
    return list.map(decorate);
  }, [total, milestoneDate, rows.length, m]);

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
            <small>of {awards.length}</small>
          </div>
          <div class="d">achievements</div>
        </div>
      </div>
      <Buddy unlocked={unlocked} />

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
                    <div class="w">Unlocked · {a.when ?? 'earlier'}</div>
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

/** The focus buddy: grows one stage at a time as you unlock achievements. Your choice is kept on this device. */
function Buddy({ unlocked }: { unlocked: number }) {
  const [species, setSpecies] = useState<Species>(() => (localStorage.getItem('fl.pet') as Species) || 'fox');
  // Test builds only: ?pet stage preview (fl.petStage) to check every drawing.
  const forced = import.meta.env.MODE === 'test' ? localStorage.getItem('fl.petStage') : null;
  const stage = forced != null ? Number(forced) : stageFor(unlocked);
  const info = SPECIES.find((x) => x.id === species) ?? SPECIES[0];
  const next = STAGE_AT[stage + 1];
  const prev = STAGE_AT[stage];
  const pick = (id: Species) => {
    localStorage.setItem('fl.pet', id);
    setSpecies(id);
  };
  return (
    <div class="buddy">
      <div class="buddy-pet">
        <Pet species={species} stage={stage} size={160} />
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
              {next - unlocked} more {next - unlocked === 1 ? 'achievement' : 'achievements'} to grow into a {info.stages[stage + 1].toLowerCase()}
            </div>
          </>
        ) : (
          <div class="hint">Fully grown. A true legend.</div>
        )}
        <div class="buddy-pick" role="radiogroup" aria-label="Choose your buddy">
          {SPECIES.map((x) => (
            <button role="radio" aria-checked={x.id === species} class={x.id === species ? 'on' : ''} onClick={() => pick(x.id)}>
              <Pet species={x.id} stage={Math.max(1, stage)} size={52} />
              <span>{x.name}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
