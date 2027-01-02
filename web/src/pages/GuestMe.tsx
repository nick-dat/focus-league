import type { BoardResponse } from '../../../shared/types';
import type { Ctx } from '../main';
import { ConnectForm, Promise_ } from './Landing';
import { useBoard } from './Board';

export function GuestMePage({ ctx }: { ctx: Ctx }) {
  const league = ctx.leagues.find((l) => l.key === ctx.guest?.code) ?? ctx.leagues[0];
  const week = useBoard(ctx, league, 'week').board;
  const month = useBoard(ctx, league, 'month').board;
  const year = useBoard(ctx, league, 'year').board;
  const all = useBoard(ctx, league, 'all').board;
  const meId = league?.meId;
  const mine = (b: BoardResponse | null) => b?.rows.find((r) => r.id === meId);
  const w = mine(week);
  const m = mine(month);
  const y = mine(year);
  const a = mine(all);
  const place = (r: ReturnType<typeof mine>, b: BoardResponse | null) =>
    r?.rank != null ? `place ${r.rank} of ${b!.rows.filter((x) => x.rank != null).length}` : 'not ranked yet';

  return (
    <div>
      <div class="label">You are</div>
      <h1>{a?.name ?? (meId ? (all ? 'Not on this table any more' : '…') : 'Just looking')}</h1>
      {!meId && (
        <p class="lede">
          <a href="#/settings">Pick yourself</a> to see your numbers.
        </p>
      )}
      {meId && (
        <div class="figures five" style={{ marginTop: 18 }}>
          <div>
            <div class="label">Today</div>
            <div class="n">{w?.today ?? '–'}</div>
            <div class="d">sessions</div>
          </div>
          <div>
            <div class="label">This week</div>
            <div class="n">{w?.value ?? '–'}</div>
            <div class="d">{place(w, week)}</div>
          </div>
          <div>
            <div class="label">This month</div>
            <div class="n">{m?.value ?? '–'}</div>
            <div class="d">{place(m, month)}</div>
          </div>
          <div>
            <div class="label">This year</div>
            <div class="n">{y?.value.toLocaleString() ?? '–'}</div>
            <div class="d">{place(y, year)}</div>
          </div>
          <div>
            <div class="label">All time</div>
            <div class="n">{a?.value.toLocaleString() ?? '–'}</div>
            <div class="d">{place(a, all)}</div>
          </div>
        </div>
      )}

      <div class="section">
        <div class="section-head">
          <h2>Want your full stats?</h2>
        </div>
        <p style={{ marginTop: 0, maxWidth: '62ch' }}>
          Right now you see public session counts. Connect your own Focusmate API key to also get your streaks, heatmap, missed sessions,
          best hours, an optional goal, and <b>your own league</b> built from your favorites. It's optional, and you keep this league too.
        </p>
        <ConnectForm ctx={ctx} onDone={() => (location.hash = '#/stats')} />
        <Promise_ />
      </div>
    </div>
  );
}
