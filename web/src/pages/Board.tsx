import { Fragment } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { BoardResponse, BoardRow, Period } from '../../../shared/types';
import { api } from '../api';
import type { Ctx, League } from '../main';
import { shortName } from '../prefs';
import { PERIOD_TAB, PERIOD_WORD, ordinal, plural, timeAgo } from '../util';

const PERIODS: Period[] = ['today', 'week', 'month', 'all'];

const TIE_TEXT = {
  first: 'Same count: the person above got there earlier, by their own clock.',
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

// The last table seen, per league and period, so there is always something to show. Public counts only, kept in this browser.
const LAST = 'fl.last';
type Kept = Record<string, { at: number; board: BoardResponse }>;
function keptBoards(): Kept {
  try {
    return JSON.parse(localStorage.getItem(LAST) || '{}') || {};
  } catch {
    return {};
  }
}
function keepBoard(key: string, board: BoardResponse) {
  try {
    const all = { ...keptBoards(), [key]: { at: Date.now(), board } };
    const newest = Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, 8);
    localStorage.setItem(LAST, JSON.stringify(Object.fromEntries(newest)));
  } catch {
    /* no room, or storage is off: only the safety copy is lost */
  }
}

const RETRY_AFTER = [3, 10, 30]; // seconds; after that the page's own every-minute refresh carries on

export function useBoard(ctx: Ctx, league: League | undefined, period: Period, retry = 0) {
  const [got, setGot] = useState<{ key: string; leagueKey: string; board: BoardResponse } | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const ids = league?.ids.join(',') ?? '';
  const key = `${league?.key}|${ids}|${period}|${ctx.prefs.weekStart}`;
  useEffect(() => {
    if (!league || !league.ids.length) return setLoading(false);
    let alive = true;
    let timer = 0;
    setLoading(true);
    const keepKey = `${league.key}|${period}|${ctx.prefs.weekStart}`;
    api
      .board(league.ids, period, ctx.prefs.weekStart)
      .then((b) => {
        if (!alive) return;
        setGot({ key, leagueKey: league.key, board: b });
        setFailed(false);
        setAttempt(0);
        keepBoard(keepKey, b);
      })
      .catch(() => {
        if (!alive) return;
        setFailed(true);
        const last = keptBoards()[keepKey];
        if (last) setGot((cur) => (cur?.key === key ? cur : { key, leagueKey: league.key, board: last.board }));
        if (attempt < RETRY_AFTER.length) timer = window.setTimeout(() => alive && setAttempt(attempt + 1), RETRY_AFTER[attempt] * 1000);
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [key, ctx.tick, retry, attempt]);
  // While a new table loads, keep showing the previous one (dimmed) so the page doesn't jump.
  // The page reads labels from the table actually shown, so nothing is mislabelled.
  const fresh = !!got && got.key === key;
  return { board: got?.board ?? null, shownLeague: got?.leagueKey ?? league?.key, stale: !fresh, loading: loading || !fresh, failed };
}

export function BoardPage({ ctx }: { ctx: Ctx }) {
  const [period, setPeriod] = useState<Period>(() => (PERIODS.includes(localStorage.getItem('fl.period') as Period) ? (localStorage.getItem('fl.period') as Period) : 'week'));

  const [showTies, setShowTies] = useState(false);
  const [retry, setRetry] = useState(0);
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
  const { board, shownLeague, stale, loading, failed } = useBoard(ctx, league, period, retry);
  const shown = ctx.leagues.find((l) => l.key === shownLeague) ?? league; // the league of the table on screen
  const sp = board?.period ?? period; // the period of the table on screen

  // Names of people the board doesn't know yet (only possible with your own key).
  const rows = board?.rows ?? [];
  const ranked = rows.filter((r) => r.rank != null);
  const unranked = rows.filter((r) => r.rank == null);
  const meId = shown?.meId ?? null;
  const me = rows.find((r) => r.id === meId);
  const above = me?.rank != null ? ranked[me.rank - 2] : undefined;
  const leader = ranked[0];
  const partners = ctx.member?.partners ?? {};
  const word = PERIOD_WORD[sp];
  const move = me?.rank != null && me.prevRank != null ? me.prevRank - me.rank : 0;
  const periodLabel = sp === 'all' ? 'All time' : sp === 'today' ? 'Today' : `This ${sp}`;
  const pickMe = () => ctx.guest && ctx.setJoined(ctx.joined.map((j) => (j.code === ctx.guest!.code ? { ...j, personId: null, asked: false } : j)));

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
        <section class={`place-card ${me.rank <= 3 ? `m${me.rank}` : ''}`} aria-label="Your place">
          <div class="pc-top">
            <span>
              {periodLabel} · <b>{shown.title}</b>
            </span>
            <span class="pc-pill">{me.rank === 1 ? 'Leader' : me.rank <= 3 ? 'Podium' : `Top ${Math.max(1, Math.ceil((me.rank / ranked.length) * 100))}%`}</span>
          </div>
          <div class="pc-main">
            <div class="pc-place">
              <span class="pc-lbl">Your place</span>
              <span class="pc-num">{me.rank}</span>
            </div>
            <span class="pc-of">of {ranked.length}</span>
          </div>
          <div class="pc-tiles">
            <div class="tile">
              <span class="k">{sp === 'all' ? 'Sessions in total' : `Sessions ${word}`}</span>
              <span class="v">{me.value.toLocaleString()}</span>
            </div>
            {move !== 0 ? (
              <div class="tile">
                <span class="k">Since yesterday</span>
                <span class={`v ${move > 0 ? 'up' : 'down'}`}>{move > 0 ? `▲ ${move}` : `▼ ${-move}`}</span>
              </div>
            ) : (
              <div class="tile">
                <span class="k">Today</span>
                <span class="v">{me.today ? `+${me.today}` : '0'}</span>
              </div>
            )}
            {above ? (
              <div class="tile hot">
                <span class="k">To pass {shortName(above.name)}</span>
                <span class="v">{(above.value - me.value + 1).toLocaleString()} more</span>
              </div>
            ) : ranked[1] ? (
              <div class="tile hot">
                <span class="k">Ahead of {shortName(ranked[1].name)}</span>
                <span class="v">by {(me.value - ranked[1].value).toLocaleString()}</span>
              </div>
            ) : null}
          </div>
          <button class="linkish pc-jump" onClick={jumpToMe}>
            Show me in the table ↓
          </button>
        </section>
      ) : me ? (
        <section class="place-card waiting" aria-label="Your place">
          <div class="pc-top">
            <span>
              {periodLabel} · <b>{shown.title}</b>
            </span>
          </div>
          <p class="pc-none">Not on the table yet</p>
          <p class="pc-sub">
            Complete a session to get on {sp === 'today' ? "today's" : sp === 'all' ? 'the' : `${word}'s`} table.
            {leader ? ` ${shortName(leader.name)} leads with ${plural(leader.value, 'session')}.` : ''}
          </p>
        </section>
      ) : (
        <section class="hero">
          <h1 style={{ marginBottom: 4 }}>{shown.title}</h1>
          {ctx.guest && !ctx.guest.personId && (
            <p class="lede" style={{ marginBottom: 0 }}>
              <button class="linkish big-link" onClick={pickMe}>
                Pick yourself
              </button>{' '}
              to see your place.
            </p>
          )}
          {meId && board && !stale && !ctx.member && (
            <p class="lede" style={{ marginBottom: 0 }}>
              You're not on this table any more.{' '}
              <button class="linkish big-link" onClick={pickMe}>
                Pick yourself again
              </button>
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
          Until a full {sp === 'today' ? 'day' : sp} has been tracked, everyone is counted from that moment, so the race is fair.
        </div>
      )}
      {board && board.pending > 0 && (
        <div class="note">
          Adding {plural(board.pending, 'person')} to the table. They appear within a few minutes.
        </div>
      )}
      {failed && (
        <div class="err">
          {board ? "Couldn't refresh the table, showing the last counts. Trying again by itself." : "Couldn't load the table. Trying again by itself."}{' '}
          <button class="linkish" onClick={() => setRetry((n) => n + 1)}>
            Try now
          </button>
        </div>
      )}
      {!board && loading && !failed && <p class="muted">Loading the table…</p>}

      {/* ---------- the table ---------- */}
      <div class={stale ? 'is-stale' : ''}>
        <table class="table">
          <thead>
            <tr>
              <th class="pos">#</th>
              <th class="mv">
                <span class="sr">Change</span>
              </th>
              <th>Name</th>
              <th class="today r">{sp === 'today' ? '' : 'Today'}</th>
              <th class="val r">{sp === 'all' ? 'Total' : 'Sessions'}</th>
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
                  tabIndex={0}
                  aria-expanded={open.has(r.id)}
                  onClick={(e) => {
                    // Your row sticks to the screen edge. When it's stuck there, a click jumps to your real place.
                    const tr = e.currentTarget as HTMLTableRowElement;
                    const stuck = isMe && Math.abs(tr.cells[0].getBoundingClientRect().top - tr.getBoundingClientRect().top) > 2;
                    if (stuck) return jumpToMe();
                    toggle(r.id);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggle(r.id);
                    }
                  }}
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
                      {[isMe ? 'You' : shared ? `${plural(shared, 'session')} together` : '', sp !== 'all' && r.counts ? `${r.counts.all.toLocaleString()} total` : '']
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </td>
                  <td class={`today r ${r.today ? 'on' : ''}`}>{sp === 'today' || r.today == null ? '' : r.today ? `+${r.today}` : '·'}</td>
                  <td class="val r">{r.value.toLocaleString()}</td>
                </tr>
                {open.has(r.id) && r.counts && (
                  <tr class="detail">
                    <td colSpan={5}>
                      <div class="detail-grid">
                        {(['today', 'week', 'month', 'all'] as Period[]).map((p) => (
                          <div class={p === sp ? 'cur' : ''}>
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
          <p class="muted">Nobody has a session {sp === 'all' ? 'yet' : `${word} yet`}. The first one takes the lead.</p>
        )}

        {unranked.length > 0 && (
          <details class="unranked">
            <summary>
              Not on the table yet ({unranked.length}) <span class="muted">· no sessions {sp === 'all' ? 'yet' : word}</span>
            </summary>
            <ul>
              {unranked.map((r) => (
                <li class={r.id === meId ? 'me' : ''}>{r.name}</li>
              ))}
            </ul>
          </details>
        )}

        {board && ranked.length + unranked.length === 1 && (
          <p class="muted">
            Only you here so far. People you mark as favorites on Focusmate appear here automatically.
          </p>
        )}
        {ranked.length > 0 && (
          <p class="legend">
            Tap a person to see their numbers · ▲▼ places moved since yesterday · +2 sessions today · = tied
          </p>
        )}

        <div class="board-foot">
          <span>
            {board?.checkedAt ? `Updated ${timeAgo(board.checkedAt)}.` : 'Updating…'} New sessions show up a few minutes after they end.
            Everyone's day, week and month follow their own time zone.
          </span>
          <button class="linkish" onClick={() => setShowTies(!showTies)} aria-expanded={showTies}>
            How are ties decided?
          </button>
        </div>
        {showTies && (
          <div class="note">
            Nobody shares a place. With the same number of sessions, the person who <b>got there first</b> ranks
            higher, counted from their own midnight so no time zone has a head start. If that's equal,
            whoever has <b>more in the longer period</b> (today → week → month → all time) goes first. If even that is equal, a{' '}
            <b>coin flip</b> decides, and it changes every day. People with no sessions in the period aren't ranked. Rows marked{' '}
            <span class="tie">=</span> were tied.
          </div>
        )}
      </div>
    </div>
  );
}
