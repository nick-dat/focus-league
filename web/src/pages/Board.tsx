import { useEffect, useState } from 'preact/hooks';
import type { BoardResponse, BoardRow, Period } from '../../../shared/types';
import { api } from '../api';
import type { Ctx, League } from '../main';
import { shortName } from '../prefs';
import { PERIOD_TAB, PERIOD_WORD, plural, timeAgo } from '../util';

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

export function useBoard(ctx: Ctx, league: League | undefined, period: Period) {
  const [board, setBoard] = useState<BoardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const ids = league?.ids.join(',') ?? '';
  useEffect(() => {
    if (!league || !league.ids.length) return setLoading(false);
    let alive = true;
    setLoading(true);
    api
      .board(league.ids, period, ctx.tz, ctx.prefs.weekStart)
      .then((b) => {
        if (!alive) return;
        setBoard(b);
        setFailed(false);
      })
      .catch(() => alive && setFailed(true))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [ids, period, ctx.tick, ctx.tz, ctx.prefs.weekStart]);
  return { board, loading, failed };
}

export function BoardPage({ ctx }: { ctx: Ctx }) {
  const [period, setPeriod] = useState<Period>(() => (PERIODS.includes(localStorage.getItem('fl.period') as Period) ? (localStorage.getItem('fl.period') as Period) : 'week'));
  const [leagueKey, setLeagueKey] = useState<string>(() => localStorage.getItem('fl.league') || 'fav');
  const [showTies, setShowTies] = useState(false);
  const league = ctx.leagues.find((l) => l.key === leagueKey) ?? ctx.leagues[0];
  useEffect(() => {
    localStorage.setItem('fl.period', period);
    if (league) localStorage.setItem('fl.league', league.key);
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
        <section class="hero" aria-label="Your place">
          <div class="label">
            Your place {word} · {league.title}
          </div>
          <div class="place">
            <span class="big">{me.rank}</span>
            <span class="of">of {ranked.length}</span>
          </div>
          <div class="line">
            <span>
              <b>{plural(me.value, 'session')}</b> {period === 'all' ? 'in total' : word}
            </span>
            {above ? (
              <span class="hot">
                {above.value - me.value + 1} more to pass {shortName(above.name)}
              </span>
            ) : (
              <span class="hot">You lead the table</span>
            )}
            {move !== 0 && (
              <span class={move > 0 ? 'up' : 'down'}>
                {move > 0 ? `▲ up ${move}` : `▼ down ${-move}`} since yesterday
              </span>
            )}
            {period !== 'today' && me.today != null && me.today > 0 && <span>+{me.today} today</span>}
          </div>
        </section>
      ) : me ? (
        <section class="hero" aria-label="Your place">
          <div class="label">
            Your place {word} · {league.title}
          </div>
          <div class="place">
            <span class="none">Not on the table yet</span>
          </div>
          <div class="line">
            <span>
              Complete a session to get on {period === 'today' ? "today's" : period === 'all' ? 'the' : `${word}'s`} table.
              {leader ? ` ${shortName(leader.name)} leads with ${plural(leader.value, 'session')}.` : ''}
            </span>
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
              <button role="tab" aria-selected={l.key === league.key} class={l.key === league.key ? 'on' : ''} onClick={() => setLeagueKey(l.key)}>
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
                <tr class={`${isMe ? 'me' : ''} ${r.rank! <= 3 ? 'lead' : ''} ${podium ? 'podium' : ''}`} key={r.id}>
                  <td class="pos">
                    {r.rank}
                    {r.tie && (
                      <span class="tie" title={TIE_TEXT[r.tie]}>
                        =
                      </span>
                    )}
                  </td>
                  <Move row={r} />
                  <td class="nm" title={r.name}>
                    {r.name}
                    {(isMe || shared) && <span class="sub">{isMe ? 'You' : `${plural(shared, 'session')} together`}</span>}
                  </td>
                  <td class={`today r ${r.today ? 'on' : ''}`}>{period === 'today' || r.today == null ? '' : r.today ? `+${r.today}` : '·'}</td>
                  <td class="val r">{r.value.toLocaleString()}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!loading && ranked.length === 0 && <p class="muted">Nobody has a session {word} yet. The first one takes the lead.</p>}

        {unranked.length > 0 && (
          <details class="unranked">
            <summary>
              Not on the table yet ({unranked.length}) <span class="muted">· no sessions {word}</span>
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
            Counts checked {board?.checkedAt ? timeAgo(board.checkedAt) : 'soon'} · refreshed after every session end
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
