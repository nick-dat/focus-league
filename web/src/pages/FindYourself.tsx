import { useEffect, useMemo, useState } from 'preact/hooks';
import type { BoardRow, LeagueInfo } from '../../../shared/types';
import { api } from '../api';
import type { Ctx } from '../main';
import type { Joined } from '../prefs';
import { possessive } from '../prefs';
import { plural } from '../util';

/** Type your Focusmate name, pick yourself. Works without a key: the list is the league's public counts. */
export function NamePicker({ ctx, info, onPick }: { ctx: Ctx; info: LeagueInfo; onPick: (id: string) => void }) {
  const [rows, setRows] = useState<BoardRow[]>([]);
  const [q, setQ] = useState('');
  useEffect(() => {
    api
      .board(info.ids, 'all', ctx.tz, ctx.prefs.weekStart)
      .then((b) => setRows(b.rows))
      .catch(() => {});
  }, [info.ids.join(',')]);
  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s.length < 2) return [];
    return rows.filter((r) => r.name.toLowerCase().includes(s)).slice(0, 8);
  }, [q, rows]);
  return (
    <>
      <input
        class="input big-input"
        placeholder="Type your Focusmate name"
        value={q}
        onInput={(e) => setQ((e.target as HTMLInputElement).value)}
        aria-label="Your Focusmate name"
      />
      {matches.length > 0 && (
        <ul class="results">
          {matches.map((m) => (
            <li>
              <button onClick={() => onPick(m.id)}>
                <span>{m.name}</span>
                <span class="muted">{plural(m.value, 'session')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {q.trim().length >= 2 && matches.length === 0 && rows.length > 0 && (
        <p class="muted">
          No one by that name here. This league is {possessive(info.ownerName)} {info.ids.length} Focusmate favorites. If you're not one of
          them, look around anyway, or add your key below to race your own favorites.
        </p>
      )}
    </>
  );
}

/** Opened an invite link without a key: pick who you are on that league's table. */
export function FindYourself({ ctx, league }: { ctx: Ctx; league: Joined }) {
  const pick = async (id: string | null) => {
    if (id) {
      await ctx.setJoined(ctx.joined.map((j) => (j.code === league.code ? { ...j, personId: id } : j)));
      api.ping('pick', id);
    } else localStorage.setItem('fl.spectator', '1');
    location.hash = '#/';
  };
  return (
    <div class="shell">
      <header class="masthead">
        <a class="mark" href="#/">
          <i />
          <span>Focus League</span>
        </a>
      </header>
      <div class="landing">
        <div class="label">You're invited to {possessive(league.info.ownerName)} league</div>
        <h1 class="display">Find yourself on the table.</h1>
        <p class="lede">Type your Focusmate name and pick yourself. No sign-up and no key needed.</p>
        <NamePicker ctx={ctx} info={league.info} onPick={pick} />
        <div class="choice">
          <button class="btn quiet" onClick={() => pick(null)}>
            Just look around
          </button>
        </div>
      </div>
    </div>
  );
}
