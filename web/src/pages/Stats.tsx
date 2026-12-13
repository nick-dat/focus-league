import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Ctx } from '../main';
import { Bars, Heatmap, fmtDayKey } from '../components/charts';
import { LATE_SEC, S, Unit, byDay, fmtHours, heatmap, periodRange, periodStats, rangeLabel, series, streaks } from '../stats';
import { dayKey } from '../../../shared/time';
import { plural } from '../util';

function Chg({ now, prev, invert = false }: { now: number; prev: number; invert?: boolean }) {
  const d = Math.round((now - prev) * 10) / 10;
  if (!Number.isFinite(d)) return null;
  const good = invert ? d < 0 : d > 0;
  return (
    <span class={`chg ${d === 0 ? 'flat' : good ? 'up' : 'down'}`} title="vs previous period">
      {d > 0 ? '+' : ''}
      {d}
    </span>
  );
}

const fmtTime = (ms: number, tz: string) => new Date(ms).toLocaleTimeString('en-US', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
const fmtDate = (ms: number, tz: string) =>
  new Date(ms).toLocaleDateString('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric' });

export function StatsPage({ ctx }: { ctx: Ctx }) {
  const m = ctx.member!;
  const st = m.settings;
  const goalOn = m.user.goalEnabled;
  const [unit, setUnit] = useState<Exclude<Unit, 'day' | 'lifetime'>>('week');
  const [offset, setOffset] = useState(0);
  const [metric, setMetric] = useState<'sessions' | 'minutes'>('sessions');
  const [day, setDay] = useState<string | null>(null);

  const now = Date.now();
  const today = dayKey(now, st.tz);
  const s = useMemo(() => streaks(m.sessions, st), [m.sessions, st]);
  const hm = useMemo(() => heatmap(m.sessions, st), [m.sessions, st]);
  const days = useMemo(() => byDay(m.sessions), [m.sessions]);
  const first = m.sessions[0]?.start ?? now;
  const [from, to] = periodRange(unit, offset, st, now, first);
  const [pFrom, pTo] = periodRange(unit, offset - 1, st, now, first);
  const cur = useMemo(() => periodStats(m.sessions, from, to), [m.sessions, from, to]);
  const prev = useMemo(() => periodStats(m.sessions, pFrom, pTo), [m.sessions, pFrom, pTo]);
  const ser = useMemo(() => series(m.sessions, unit, from, to, st.tz), [m.sessions, unit, from, to, st.tz]);
  const monthFrom = periodRange('month', 0, st, now, first)[0];
  const monthMissed = m.sessions.filter((x) => x.missed && x.start >= monthFrom).length;
  const td = days.get(today);
  const yearCells = hm.weeks.flat().filter((c) => !c.future);
  const yearSessions = yearCells.reduce((a, c) => a + c.sessions, 0);
  const yearMinutes = yearCells.reduce((a, c) => a + c.minutes, 0);
  const prevWord = unit === 'week' ? 'last week' : unit === 'month' ? 'last month' : 'last year';

  return (
    <div>
      <div class="kicker">Your stats · {st.tz}</div>
      <h1>{m.user.name.trim()}</h1>

      <div class="figures" style={{ marginTop: 18 }}>
        <div>
          <div class="kicker">Today</div>
          <div class="n">
            {td?.sessions ?? 0}
            <small>{td?.minutes ?? 0} min</small>
          </div>
          <div class="d">{goalOn ? `goal ${plural(st.dailySessions, 'session')} or ${st.dailyMinutes} min` : 'completed sessions'}</div>
        </div>
        <div>
          <div class="kicker">Daily streak</div>
          <div class="n">
            {s.daily.current}
            <small>record {s.daily.record}</small>
          </div>
          <div class="d">{s.daily.aliveToday ? 'today counted ✓' : 'one session today keeps it'}</div>
        </div>
        <div>
          <div class="kicker">Lifetime</div>
          <div class="n">{m.user.totalCount.toLocaleString()}</div>
          <div class="d">sessions on Focusmate</div>
        </div>
        <div>
          <div class="kicker">Missed this month</div>
          <div class="n" style={{ color: monthMissed ? 'var(--down)' : undefined }}>{monthMissed}</div>
          <div class="d">booked, never joined</div>
        </div>
      </div>

      {/* ---------- activity ---------- */}
      <div class="section">
        <div class="section-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button class="icon-btn" onClick={() => setOffset(offset - 1)} disabled={from <= first} aria-label="Previous">
              ‹
            </button>
            <h2 style={{ minWidth: 170, textAlign: 'center' }}>{rangeLabel(unit, from, to, st.tz)}</h2>
            <button class="icon-btn" onClick={() => setOffset(offset + 1)} disabled={offset >= 0} aria-label="Next">
              ›
            </button>
          </div>
          <div class="tabs">
            {(['week', 'month', 'year'] as const).map((u) => (
              <button
                class={unit === u ? 'on' : ''}
                onClick={() => {
                  setUnit(u);
                  setOffset(0);
                }}
              >
                {u[0].toUpperCase() + u.slice(1)}
              </button>
            ))}
          </div>
        </div>
        <div class="figures" style={{ borderTop: 0 }}>
          <div>
            <div class="kicker">Sessions</div>
            <div class="n">
              {cur.sessions}
              <Chg now={cur.sessions} prev={prev.sessions} />
            </div>
            <div class="d">
              {prev.sessions} {prevWord}
            </div>
          </div>
          <div>
            <div class="kicker">Hours</div>
            <div class="n">
              {fmtHours(cur.minutes)}
              <Chg now={+fmtHours(cur.minutes)} prev={+fmtHours(prev.minutes)} />
            </div>
            <div class="d">
              {fmtHours(prev.minutes)} {prevWord}
            </div>
          </div>
          <div>
            <div class="kicker">Missed</div>
            <div class="n">
              {cur.missed.length}
              <Chg now={cur.missed.length} prev={prev.missed.length} invert />
            </div>
            <div class="d">{cur.booked ? `${Math.round((cur.missed.length / cur.booked) * 100)}% of booked` : 'nothing booked'}</div>
          </div>
          <div>
            <div class="kicker">Partners</div>
            <div class="n">
              {cur.partners}
              <small>{cur.repeatPartners} repeat</small>
            </div>
            <div class="d">
              late joins {cur.late} ({cur.joined ? Math.round((cur.late / cur.joined) * 100) : 0}%)
            </div>
          </div>
        </div>
        <div style={{ marginTop: 18 }}>
          <Bars
            data={ser.map((d) => ({
              label: d.label,
              key: d.key,
              value: d.sessions,
              tip: `${unit === 'year' ? d.label : fmtDayKey(d.key)}\n${plural(d.sessions, 'session')} · ${fmtHours(d.minutes)} h`,
            }))}
            target={goalOn && unit !== 'year' ? st.dailySessions : undefined}
            selected={day}
            onSelect={unit === 'year' ? undefined : (k) => setDay(k === day ? null : k)}
          />
        </div>
      </div>

      {/* ---------- heatmap ---------- */}
      <div class="section">
        <div class="section-head">
          <h2>Last 12 months</h2>
          <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
            <span class="small muted">
              {plural(yearSessions, 'session')} · {fmtHours(yearMinutes)} h
            </span>
            <div class="tabs">
              <button class={metric === 'sessions' ? 'on' : ''} onClick={() => setMetric('sessions')}>
                Sessions
              </button>
              <button class={metric === 'minutes' ? 'on' : ''} onClick={() => setMetric('minutes')}>
                Hours
              </button>
            </div>
          </div>
        </div>
        <Heatmap
          weeks={hm.weeks}
          months={hm.months}
          metric={metric}
          weekStart={st.weekStart}
          selected={day}
          onSelect={(k) => setDay(k === day ? null : k)}
        />
        {day && <DayDetail day={day} sessions={m.sessions} names={m.names} tz={st.tz} onClose={() => setDay(null)} />}
      </div>

      {/* ---------- streaks ---------- */}
      <div class="section">
        <div class="section-head">
          <h2>Streaks</h2>
          <span class="small muted">weekends never break a daily streak</span>
        </div>
        <table class="data">
          <thead>
            <tr>
              <th>Streak</th>
              <th>Current</th>
              <th>Record</th>
              <th />
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Daily (any session)</td>
              <td>
                <b>{s.daily.current}</b> {s.daily.current === 1 ? 'day' : 'days'}
              </td>
              <td>{plural(s.daily.record, 'day')}</td>
              <td class="muted wrap">{s.daily.recordFrom ? `${fmtDayKey(s.daily.recordFrom, { month: 'short', day: 'numeric', year: 'numeric' })} – ${fmtDayKey(s.daily.recordTo!, { month: 'short', day: 'numeric', year: 'numeric' })}` : ''}</td>
            </tr>
            {goalOn && (
              <tr>
                <td>
                  Goal days ({st.dailySessions}+ or {st.dailyMinutes}+ min)
                </td>
                <td>
                  <b>{s.goal.current}</b> {s.goal.current === 1 ? 'day' : 'days'}
                </td>
                <td>{plural(s.goal.record, 'day')}</td>
                <td class="muted wrap">{s.goal.recordFrom ? `${fmtDayKey(s.goal.recordFrom, { month: 'short', day: 'numeric' })} – ${fmtDayKey(s.goal.recordTo!, { month: 'short', day: 'numeric', year: 'numeric' })}` : ''}</td>
              </tr>
            )}
            <tr>
              <td>Weekly</td>
              <td>
                <b>{s.weekly}</b> weeks
              </td>
              <td />
              <td />
            </tr>
            <tr>
              <td>Monthly</td>
              <td>
                <b>{s.monthly}</b> months
              </td>
              <td />
              <td />
            </tr>
          </tbody>
        </table>
      </div>

      {/* ---------- missed ---------- */}
      <UnsureList ctx={ctx} />
      <MissedList missed={cur.missed} tz={st.tz} label={rangeLabel(unit, from, to, st.tz)} />

      {/* ---------- time of day ---------- */}
      <div class="section">
        <div class="section-head">
          <h2>When you focus</h2>
          <span class="small muted">{rangeLabel(unit, from, to, st.tz)} · by start time</span>
        </div>
        <Bars
          height={140}
          data={cur.byHour.map((v, h) => ({
            label: h % 3 === 0 ? `${String(h).padStart(2, '0')}h` : '',
            key: String(h),
            value: v,
            tip: `${String(h).padStart(2, '0')}:00–${String(h).padStart(2, '0')}:59\n${plural(v, 'session')}`,
          }))}
        />
      </div>

      <RecentTable ctx={ctx} sessions={m.sessions.filter((x) => !x.upcoming)} names={m.names} tz={st.tz} />
    </div>
  );
}

function DayDetail({ day, sessions, names, tz, onClose }: { day: string; sessions: S[]; names: Record<string, string>; tz: string; onClose: () => void }) {
  const list = sessions.filter((s) => s.day === day);
  const done = list.filter((s) => s.completed);
  return (
    <div class="note" style={{ marginTop: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginBottom: 8 }}>
        <b>
          {fmtDayKey(day, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} · {plural(done.length, 'session')} ·{' '}
          {done.reduce((a, s) => a + s.dur, 0)} min
        </b>
        <button class="icon-btn" onClick={onClose} aria-label="Close" style={{ width: 24, height: 24 }}>
          ×
        </button>
      </div>
      {list.length === 0 ? (
        <span class="muted">No sessions this day.</span>
      ) : (
        <SessionRows list={list} names={names} tz={tz} showDate={false} />
      )}
    </div>
  );
}

function SessionRows({ list, names, tz, showDate }: { list: S[]; names: Record<string, string>; tz: string; showDate: boolean }) {
  return (
    <div class="scroll-x">
      <table class="data">
        <thead>
          <tr>
            {showDate && <th>Date</th>}
            <th>Time</th>
            <th>Min</th>
            <th>Joined</th>
            <th>Done</th>
            <th>Partner</th>
            <th>Title</th>
          </tr>
        </thead>
        <tbody>
          {list.map((s) => (
            <tr>
              {showDate && <td>{fmtDate(s.start, tz)}</td>}
              <td>{fmtTime(s.start, tz)}</td>
              <td>{s.dur}</td>
              <td>
                {s.joined == null ? (
                  <span class="tag no" title={s.gone ? 'Never joined, then cancelled by Focusmate' : 'Never joined'}>
                    missed
                  </span>
                ) : (s.lateSec ?? 0) > LATE_SEC ? (
                  <span class="tag mid">{Math.round((s.lateSec ?? 0) / 60)} min late</span>
                ) : (
                  <span class="tag ok">on time</span>
                )}
              </td>
              <td>{s.completed ? <span class="tag ok">yes</span> : <span class="tag no">no</span>}</td>
              <td class="muted">{s.partner ? names[s.partner] ?? '—' : '—'}</td>
              <td class="wrap muted">{s.title || ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MissedList({ missed, tz, label }: { missed: S[]; tz: string; label: string }) {
  const [all, setAll] = useState(false);
  const list = [...missed].reverse();
  return (
    <div class="section">
      <div class="section-head">
        <h2>Missed sessions</h2>
        <span class="small muted">{label} · booked, never joined</span>
      </div>
      {list.length === 0 ? (
        <p class="small" style={{ margin: 0 }}>
          None in this period. 🎯
        </p>
      ) : (
        <>
          <table class="data">
            <tbody>
              {(all ? list : list.slice(0, 5)).map((s) => (
                <tr>
                  <td>{fmtDate(s.start, tz)}</td>
                  <td>{fmtTime(s.start, tz)}</td>
                  <td>{s.dur} min</td>
                  <td class="muted">{s.gone ? 'then cancelled by Focusmate' : 'still listed as a no-show'}</td>
                  <td class="wrap muted">{s.title || ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {list.length > 5 && (
            <button class="btn quiet" style={{ marginTop: 10 }} onClick={() => setAll(!all)}>
              {all ? 'Show less' : `Show all ${list.length}`}
            </button>
          )}
        </>
      )}
    </div>
  );
}

function RecentTable({ ctx, sessions, names, tz }: { ctx: Ctx; sessions: S[]; names: Record<string, string>; tz: string }) {
  const [n, setN] = useState(10);
  const list = [...sessions].reverse();
  // Partner names come straight from Focusmate with your key (a few at a time, cached on this device).
  const want = list
    .slice(0, n)
    .map((x) => x.partner)
    .filter((p): p is string => !!p && !(p in names));
  useEffect(() => {
    if (want.length) ctx.lookupNames(want);
  }, [want.join(',')]);
  return (
    <div class="section">
      <div class="section-head">
        <h2>Recent sessions</h2>
      </div>
      <SessionRows list={list.slice(0, n)} names={names} tz={tz} showDate />
      {list.length > n && (
        <button class="btn quiet" style={{ marginTop: 10 }} onClick={() => setN(n + 25)}>
          Show more
        </button>
      )}
    </div>
  );
}

function UnsureList({ ctx }: { ctx: Ctx }) {
  const list = ctx.member!.unsure;
  const tz = ctx.member!.settings.tz;
  if (!list.length) return null;
  return (
    <div class="section">
      <div class="section-head">
        <h2>Did you miss these?</h2>
      </div>
      <p style={{ marginTop: 0 }}>
        These booked sessions disappeared from Focusmate while the site was closed, so it can't tell whether you cancelled them or
        Focusmate cancelled them after you didn't show up. One tap each:
      </p>
      <table class="data">
        <tbody>
          {list.map((t) => (
            <tr>
              <td>{fmtDate(t.start, tz)}</td>
              <td>{fmtTime(t.start, tz)}</td>
              <td>{t.dur} min</td>
              <td class="wrap" style={{ textAlign: 'right' }}>
                <button class="btn danger" style={{ padding: '4px 10px', marginRight: 6 }} onClick={() => ctx.resolveUnsure(t.id, 'missed')}>
                  I missed it
                </button>
                <button class="btn quiet" style={{ padding: '4px 10px' }} onClick={() => ctx.resolveUnsure(t.id, 'cancelled')}>
                  I cancelled it
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
