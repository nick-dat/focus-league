import { plural } from '../util';
import { useMemo } from 'preact/hooks';
import type { Ctx } from '../main';
import { GoalChart } from '../components/charts';
import { goal } from '../stats';

export function GoalPage({ ctx }: { ctx: Ctx }) {
  const m = ctx.member!;
  const st = m.settings;
  const now = Date.now();
  const g = useMemo(() => goal(m.sessions, st, m.user.totalCount, now), [m.sessions, st, m.user.totalCount]);
  const pct = Math.min(100, (g.current / g.target) * 100);
  const reached = g.current >= g.target;
  const onTrack = g.projectedAtDeadline >= g.target;
  const deadlineLabel = new Date(g.deadline - 1).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: st.tz });
  const finishLabel = g.projectedFinish
    ? new Date(g.projectedFinish).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: st.tz })
    : '—';
  const todayLeft = Math.max(0, st.dailySessions - g.todaySessions);
  const todayDone = g.todaySessions >= st.dailySessions || g.todayMinutes >= st.dailyMinutes;

  return (
    <div>
      <div class="kicker">Goal · by {deadlineLabel}</div>
      <div class="standing" style={{ marginTop: 6 }}>
        <div class="pos" style={{ fontSize: 84 }}>
          {g.current.toLocaleString()}
        </div>
        <div class="ctx">
          <div style={{ fontSize: 17 }}>
            of <b>{g.target.toLocaleString()}</b> sessions · {pct.toFixed(1)}%
          </div>
          <div class="muted small">{reached ? 'Goal reached. Set a new one in Settings.' : `${(g.target - g.current).toLocaleString()} to go in ${plural(g.daysLeft, 'day')}`}</div>
        </div>
      </div>
      <div class={`meter ${reached ? 'done' : ''}`} style={{ marginTop: 16 }}>
        <div style={{ width: `${pct}%` }} />
      </div>
      <div class="small muted" style={{ marginTop: 8 }}>
        Next milestone <b style={{ color: 'var(--ink)' }}>{g.nextMilestone.toLocaleString()}</b> · {g.nextMilestone - g.current} to go
      </div>

      <div class="figures" style={{ marginTop: 26 }}>
        <div>
          <div class="kicker">Needed / day</div>
          <div class="n">{g.perDayNeeded.toFixed(2)}</div>
          <div class="d">from today to the deadline</div>
        </div>
        <div>
          <div class="kicker">Your pace</div>
          <div class="n">
            {g.pace30.toFixed(2)}
            <span class={`chg ${onTrack ? 'up' : 'down'}`}>{onTrack ? 'ON TRACK' : 'BEHIND'}</span>
          </div>
          <div class="d">per day, last 30 days</div>
        </div>
        <div>
          <div class="kicker">At this pace</div>
          <div class="n" style={{ fontSize: 24, paddingTop: 6 }}>
            {finishLabel}
          </div>
          <div class="d">
            {g.projectedAtDeadline.toLocaleString()} by the deadline ({onTrack ? '+' : ''}
            {(g.projectedAtDeadline - g.target).toLocaleString()})
          </div>
        </div>
        <div>
          <div class="kicker">This week</div>
          <div class="n">
            {g.weekSessions}
            <small>/ {g.weekNeeded}</small>
          </div>
          <div class="d">{g.weekSessions >= g.weekNeeded ? 'week target done ✓' : `${g.weekNeeded - g.weekSessions} more this week`}</div>
        </div>
      </div>

      <div class="section">
        <div class="section-head">
          <h2>Today</h2>
          <span class="small muted">
            {plural(st.dailySessions, 'session')} or {st.dailyMinutes} minutes
          </span>
        </div>
        <div class="row" style={{ gap: 24 }}>
          <div>
            <div class="small" style={{ marginBottom: 6 }}>
              <b>{g.todaySessions}</b> / {plural(st.dailySessions, 'session')}
            </div>
            <div class={`meter ${g.todaySessions >= st.dailySessions ? 'done' : ''}`}>
              <div style={{ width: `${Math.min(100, (g.todaySessions / st.dailySessions) * 100)}%` }} />
            </div>
          </div>
          <div>
            <div class="small" style={{ marginBottom: 6 }}>
              <b>{g.todayMinutes}</b> / {st.dailyMinutes} minutes
            </div>
            <div class={`meter ${g.todayMinutes >= st.dailyMinutes ? 'done' : ''}`}>
              <div style={{ width: `${Math.min(100, (g.todayMinutes / st.dailyMinutes) * 100)}%` }} />
            </div>
          </div>
        </div>
        <p class="small muted" style={{ margin: '12px 0 0' }}>
          {todayDone ? "Today's goal is done. Anything extra moves you up the table." : `${todayLeft} more session${todayLeft === 1 ? '' : 's'} to hit today's goal.`}
        </p>
      </div>

      <div class="section">
        <div class="section-head">
          <h2>Path to {g.target.toLocaleString()}</h2>
        </div>
        <GoalChart points={g.cumulative} now={now} current={g.current} target={g.target} deadline={g.deadline} pace30={g.pace30} />
      </div>
    </div>
  );
}
