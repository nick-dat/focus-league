import { ThemeButton } from '../theme';
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { BoardRow, LeagueInfo } from '../../../shared/types';
import { api } from '../api';
import type { Ctx } from '../main';
import type { Joined } from '../prefs';
import { possessive } from '../prefs';
import { plural } from '../util';

/** Type your Focusmate name, pick yourself. Works without a key: the list is the league's public counts. */
export function NamePicker({ ctx, info, onPick, hint }: { ctx: Ctx; info: LeagueInfo; onPick: (id: string) => void; hint?: string }) {
  const [rows, setRows] = useState<BoardRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState('');
  const load = () => {
    setFailed(false);
    api
      .board(info.ids, 'all', ctx.tz, ctx.prefs.weekStart)
      .then((b) => setRows(b.rows))
      .catch(() => setFailed(true));
  };
  useEffect(load, [info.ids.join(',')]);
  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s.length < 2 || !rows) return [];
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
      {failed && (
        <p class="err">
          Couldn't load the names.{' '}
          <button class="linkish" onClick={load}>
            Try again
          </button>
        </p>
      )}
      {!rows && !failed && q.trim().length >= 2 && <p class="muted">Loading names…</p>}
      {q.trim().length >= 2 && matches.length === 0 && rows && rows.length > 0 && (
        <p class="muted">
          No one by that name here. This league is {possessive(info.ownerName)} Focusmate favorites. {hint ?? ''}
        </p>
      )}
    </>
  );
}

/** Opened an invite link without a key: pick who you are on that league's table. */
export function FindYourself({ ctx, league }: { ctx: Ctx; league: Joined }) {
  const pick = async (id: string | null) => {
    if (id) {
      await ctx.setJoined(ctx.joined.map((j) => (j.code === league.code ? { ...j, personId: id, asked: true } : j)));
      api.ping('pick', id);
    } else ctx.setSpectator(true);
    location.hash = '#/';
  };
  return (
    <div class="shell">
      <header class="masthead">
        <a class="mark" href="#/">
          <i />
          <span>Focus League</span>
        </a>
        <div style={{ marginLeft: 'auto' }}>
          <ThemeButton />
        </div>
      </header>
      <div class="landing">
        <div class="label">{league.code === 'public' ? `${possessive(league.info.ownerName)} league` : `You're invited to ${possessive(league.info.ownerName)} league`}</div>
        <h1 class="display">Find yourself on the table.</h1>
        <p class="lede">Type your Focusmate name and pick yourself. No sign-up and no key needed.</p>
        <NamePicker ctx={ctx} info={league.info} onPick={pick} hint="If you're not one of them, just look around." />
        <div class="choice">
          <button class="btn quiet" onClick={() => pick(null)}>
            Just look around
          </button>
          <p class="hint" style={{ marginTop: 12 }}>
            Want your own league of your favorites, too? After looking around, add your Focusmate key (optional) in Settings.
          </p>
        </div>
      </div>
    </div>
  );
}
