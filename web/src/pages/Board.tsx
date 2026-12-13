import { Fragment } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { BoardResponse, BoardRow, Period } from '../../../shared/types';
import { api } from '../api';
import type { Ctx, League } from '../main';
import { shortName } from '../prefs';
import { PERIOD_TAB, PERIOD_WORD, ordinal, plural, timeAgo } from '../util';

const PERIODS: Period[] = ['today', 'week', 'month', 'all'];

const TIE_TEXT = {
  first: 'Same count: the person above got there first.',
  longer: 'Same count, same time: the person above has more in the longer period.',
  coin: 'Completely tied: decided by a daily coin flip.',
} as const;

function Move({ row }: { row: BoardRow }) {
  if (row.prevRank == null || row.rank == null) return <td class="mv" />;
  const d = row.prevRank - row.rank;
  if (d > 0) return <td class="mv up" title={`Up ${d} since this time yesterday`}>▲{d}</td>;
  if (d < 0) return <td class="mv down" title={`Down ${-d} since this time yesterday`}>▼{-d}</td>;
  return <td class="mv same" title="Same place as this time yesterday">–</td>;
}

/** Ring around your place: how much of the league you're ahead of. */
function Ring({ share, label, num, of }: { share: number; label: string; num: string; of: string }) {
  const r = 64;
  const c = 2 * Math.PI * r;
  return (
    <div class="pc-ring">
      <svg viewBox="0 0 150 150" aria-hidden="true">
        <circle class="track" cx="75" cy="75" r={r} fill="none" stroke-width="13" />
        <circle class="arc" cx="75" cy="75" r={r} fill="none" stroke-width="13" stroke-linecap="round" stroke-dasharray={c} stroke-dashoffset={c * (1 - Math.max(0.02, Math.min(1, share)))} />
      </svg>
      <div class="in">
        <span class="lbl">{label}</span>
        <span class="num">{num}</span>
        <span class="of">{of}</span>
      </div>
    </div>
  );
}

export function useBoard(ctx: Ctx, league: League | undefined, period: Period) {
  const [got, setGot] = useState<{ key: string; board: BoardResponse } | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const ids = league?.ids.join(',') ?? '';
  const key = `${league?.key}|${ids}|${period}|${ctx.tz}|${ctx.prefs.weekStart}`;
  useEffect(() => {
    if (!league || !league.ids.length) return setLoading(false);
    let alive = true;
    setLoading(true);
    api
      .board(league.ids, period, ctx.tz, ctx.prefs.weekStart)
      .then((b) => {
        if (!alive) return;
        setGot({ key, board: b });
        setFailed(false);
      })
      .catch(() => alive && setFailed(true))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [key, ctx.tick]);
  // Never show the previous league's or period's table as if it were this one.
  const board = got && got.key === key ? got.board : null;
  return { board, loading: loading || !board, failed };
}

export function BoardPage({ ctx }: { ctx: Ctx }) {
  const [period, setPeriod] = useState<Period>(() => (PERIODS.includes(localStorage.getItem('fl.period') as Period) ? (localStorage.getItem('fl.period') as Period) : 'week'));

  const [showTies, setShowTies] = useState(false);
  const [open, setOpen] = useState<Set<string>>(new Set()); // rows whose details are shown (several at once)
  const toggle = (id: string, force?: boolean) =>
    setOpen((cur) => {
      const next = new Set(cur);
      if (force ?? !next.has(id)) next.add(id);
      else next.delete(id);
      return next;
    });
  /** Scroll to your real place in the table (your row also sticks to the screen edge) and open your numbers. */
  const jumpToMe = () => {
    const meRow = meId ? document.querySelector<HTMLElement>(`tr[data-id="${meId}"]`) : null;
    if (!meRow || !meId) return;
    toggle(meId, true);
    const top = meRow.getBoundingClientRect().top + window.scrollY - window.innerHeight / 3;
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  };
  const league = ctx.leagues.find((l) => l.key === ctx.leagueKey) ?? ctx.leagues[0];
  useEffect(() => {
    localStorage.setItem('fl.period', period);
  }, [period, league?.key]);
  const { board, loading, failed } = useBoard(ctx, league, period);

  // Names of people the board doesn't know yet (only possible with your own key).
  const rows = board?.rows ?? [];
  const ranked = rows.filter((r) => r.rank != null);
  const unranked = rows.filter((r) => r.rank == null);
  const meId = league?.meId ?? null;
  const me = rows.find((r) => r.id === meId);
  const above = me?.rank != null ? ranked[me.rank - 2] : undefined;
  const leader = ranked[0];
  const partners = ctx.member?.partners ?? {};
  const word = PERIOD_WORD[period];
  const move = me?.rank != null && me.prevRank != null ? me.prevRank - me.rank : 0;

  if (!league)
    return (
      <div>
        <h1>No league yet</h1>
        <p class="lede">Connect your Focusmate key in <a href="#/settings">Settings</a>, or open an invite link from a friend.</p>
      </div>
    );

  return (
    <div>
      {/* ---------- where you stand ---------- */}
      {me && me.rank != null ? (
        <section class={`place-card ${me.rank === 1 ? 'm1' : ''}`} aria-label="Your place">
          <Ring share={ranked.length > 1 ? (ranked.length - me.rank) / (ranked.length - 1) : 1} label="Place" num={String(me.rank)} of={`of ${ranked.length}`} />
          <div class="pc-body">
            <div class="pc-top">
              {period === 'all' ? 'All time' : PERIOD_TAB[period] === 'Today' ? 'Today' : `This ${period}`} · <b>{league.title}</b>
            </div>
            {above ? (
              <p class="pc-head">
                {(above.value - me.value + 1).toLocaleString()} more to pass {shortName(above.name)}
              </p>
            ) : (
              <p class="pc-head">You're in first place</p>
            )}
            <p class="pc-sub">
              {above
                ? ranked.length > 1
                  ? `Ahead of ${Math.round(((ranked.length - me.rank) / ranked.length) * 100)}% of the league`
                  : ''
                : ranked[1]
                  ? `${(me.value - ranked[1].value).toLocaleString()} ahead of ${shortName(ranked[1].name)}`
                  : 'Nobody else yet'}
            </p>
            <div class="pc-stats">
              <div>
                <span class="k">{period === 'all' ? 'Sessions in total' : `Sessions ${word}`}</span>
                <span class="v">{me.value.toLocaleString()}</span>
              </div>
              {period !== 'today' && me.today != null && (
                <div>
                  <span class="k">Today</span>
                  <span class="v">{me.today ? `+${me.today}` : '0'}</span>
                </div>
              )}
              {move !== 0 && (
                <div>
                  <span class="k">Since yesterday</span>
                  <span class={`v ${move > 0 ? 'up' : 'down'}`}>{move > 0 ? `▲ ${move}` : `▼ ${-move}`}</span>
                </div>
              )}
            </div>
            <button class="linkish pc-jump" onClick={jumpToMe}>
              Show me in the table ↓
            </button>
          </div>
        </section>
      ) : me ? (
        <section class="place-card waiting" aria-label="Your place">
          <Ring share={0} label="Place" num="–" of={`of ${ranked.length}`} />
          <div class="pc-body">
            <div class="pc-top">
              {period === 'all' ? 'All time' : period === 'today' ? 'Today' : `This ${period}`} · <b>{league.title}</b>
            </div>
            <p class="pc-none">Not on the table yet</p>
            <p class="pc-sub" style={{ margin: 0 }}>
              Complete a session to get on {period === 'today' ? "today's" : period === 'all' ? 'the' : `${word}'s`} table.
              {leader ? ` ${shortName(leader.name)} leads with ${plural(leader.value, 'session')}.` : ''}
            </p>
          </div>
        </section>
      ) : (
        <section class="hero">
          <h1 style={{ marginBottom: 4 }}>{league.title}</h1>
          {ctx.guest && !ctx.guest.personId && (
            <p class="lede" style={{ marginBottom: 0 }}>
              <a href="#/settings">Pick yourself</a> to see your place.
            </p>
          )}
          {meId && board && !ctx.member && (
            <p class="lede" style={{ marginBottom: 0 }}>
              You're not on this table any more. <a href="#/settings">Pick yourself again</a>.
            </p>
          )}
        </section>
      )}

      {/* ---------- controls ---------- */}
      <div class="bar-row">
        <div class="tabs" role="tablist" aria-label="Period">
          {PERIODS.map((p) => (
            <button role="tab" aria-selected={period === p} class={period === p ? 'on' : ''} onClick={() => setPeriod(p)}>
              {PERIOD_TAB[p]}
            </button>
          ))}
        </div>
        <div class="grow" />
        {ctx.leagues.length > 1 && (
          <div class="tabs" role="tablist" aria-label="League">
            {ctx.leagues.map((l) => (
              <button role="tab" aria-selected={l.key === league.key} class={l.key === league.key ? 'on' : ''} onClick={() => ctx.setLeagueKey(l.key)}>
                {l.title}
              </button>
            ))}
          </div>
        )}
      </div>

      {board?.trackingSince && (
        <div class="note">
          Counting began {new Date(board.trackingSince).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.
          Until a full {period === 'today' ? 'day' : period} has been tracked, everyone is counted from that moment, so the race is fair.
        </div>
      )}
      {board && board.pending > 0 && (
        <div class="note">
          Adding {plural(board.pending, 'person')} to the table. They appear within a few minutes.
        </div>
      )}
      {failed && !board && <div class="err">Could not load the table. It will retry in a minute.</div>}

      {/* ---------- the table ---------- */}
      <div style={{ opacity: loading && !board ? 0.5 : 1 }}>
        <table class="table">
          <thead>
            <tr>
              <th class="pos">#</th>
              <th class="mv">
                <span class="sr">Change</span>
              </th>
              <th>Name</th>
              <th class="today r">{period === 'today' ? '' : 'Today'}</th>
              <th class="val r">{period === 'all' ? 'Total' : 'Sessions'}</th>
            </tr>
          </thead>
          <tbody>
            {ranked.map((r, i) => {
              const podium = r.rank === 3 && ranked.length > 3;
              const shared = partners[r.id];
              const isMe = r.id === meId;
              return (
                <Fragment key={r.id}>
                <tr
                  class={`pick ${isMe ? 'me' : ''} ${r.rank! <= 3 ? 'lead' : ''} ${podium ? 'podium' : ''} ${open.has(r.id) ? 'open' : ''}`}
                  data-id={r.id}
                  onClick={() => (isMe && !open.has(r.id) ? jumpToMe() : toggle(r.id))}
                  title={isMe ? 'Show my numbers' : 'Show their numbers'}
                >
                  <td class="pos">
                    {r.rank}
                    {r.tie && (
                      <span class="tie" title={TIE_TEXT[r.tie]}>
                        =
                      </span>
                    )}
                  </td>
                  <Move row={r} />
                  <td class="nm">
                    {r.name}
                    <span class="sub">
                      {[isMe ? 'You' : shared ? `${plural(shared, 'session')} together` : '', period !== 'all' && r.counts ? `${r.counts.all.toLocaleString()} total` : '']
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </td>
                  <td class={`today r ${r.today ? 'on' : ''}`}>{period === 'today' || r.today == null ? '' : r.today ? `+${r.today}` : '·'}</td>
                  <td class="val r">{r.value.toLocaleString()}</td>
                </tr>
                {open.has(r.id) && r.counts && (
                  <tr class="detail">
                    <td colSpan={5}>
                      <div class="detail-grid">
                        {(['today', 'week', 'month', 'all'] as Period[]).map((p) => (
                          <div class={p === period ? 'cur' : ''}>
                            <span class="k">{p === 'all' ? 'All time' : p === 'today' ? 'Today' : `This ${p}`}</span>
                            <span class="v">{r.counts[p] == null ? '–' : r.counts[p]!.toLocaleString()}</span>
                          </div>
                        ))}
                      </div>
                    </td>
                  </tr>
                )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
        {board && !failed && board.pending === 0 && ranked.length === 0 && (
          <p class="muted">Nobody has a session {period === 'all' ? 'yet' : `${word} yet`}. The first one takes the lead.</p>
        )}

        {unranked.length > 0 && (
          <details class="unranked">
            <summary>
              Not on the table yet ({unranked.length}) <span class="muted">· no sessions {period === 'all' ? 'yet' : word}</span>
            </summary>
            <ul>
              {unranked.map((r) => (
                <li class={r.id === meId ? 'me' : ''}>{r.name}</li>
              ))}
            </ul>
          </details>
        )}

        <div class="board-foot">
          <span>
            {board?.checkedAt ? `Counts checked ${timeAgo(board.checkedAt)}` : 'Counts are being checked'} · refreshed after every session end
          </span>
          <button class="linkish" onClick={() => setShowTies(!showTies)} aria-expanded={showTies}>
            How are ties decided?
          </button>
        </div>
        {showTies && (
          <div class="note">
            Nobody shares a place. With the same number of sessions, the person who <b>got there first</b> ranks higher. If that's equal,
            whoever has <b>more in the longer period</b> (today → week → month → all time) goes first. If even that is equal, a{' '}
            <b>coin flip</b> decides, and it changes every day. People with no sessions in the period aren't ranked. Rows marked{' '}
            <span class="tie">=</span> were tied.
          </div>
        )}
      </div>
    </div>
  );
}
