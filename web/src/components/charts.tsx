import type { HeatCell } from '../stats';

// ---------- tooltip (one shared node, text only) ----------

function tipEl(): HTMLElement | null {
  return document.getElementById('tip');
}
export function showTip(target: Element, text: string) {
  const el = tipEl();
  if (!el) return;
  const r = target.getBoundingClientRect();
  el.textContent = text;
  el.style.display = 'block';
  const x = Math.min(window.innerWidth - 90, Math.max(90, r.left + r.width / 2));
  el.style.left = `${x}px`;
  el.style.top = `${r.top}px`;
}
export function hideTip() {
  const el = tipEl();
  if (el) el.style.display = 'none';
}
export function tip(text: () => string) {
  return {
    onMouseEnter: (e: MouseEvent) => showTip(e.currentTarget as Element, text()),
    onMouseLeave: hideTip,
    onTouchStart: (e: TouchEvent) => showTip(e.currentTarget as Element, text()),
  };
}

export const fmtDayKey = (key: string, opts: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) =>
  new Date(key + 'T12:00:00Z').toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' });

// ---------- heatmap ----------

const HEAT = ['var(--heat-0)', 'var(--heat-1)', 'var(--heat-2)', 'var(--heat-3)', 'var(--heat-4)', 'var(--heat-5)'];

export function Heatmap({
  weeks,
  months,
  metric,
  weekStart,
  selected,
  onSelect,
}: {
  weeks: HeatCell[][];
  months: { col: number; label: string }[];
  metric: 'sessions' | 'minutes';
  weekStart: number;
  selected?: string | null;
  onSelect?: (key: string) => void;
}) {
  const cell = 12;
  const gap = 3;
  const left = 30;
  const top = 18;
  const th = metric === 'sessions' ? [1, 2, 4, 6, 8] : [25, 50, 100, 150, 200];
  const level = (v: number) => (v <= 0 ? 0 : th.filter((t) => v >= t).length || 1);
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const w = left + weeks.length * (cell + gap);
  const h = top + 7 * (cell + gap);
  const label = (c: HeatCell) =>
    `${fmtDayKey(c.key)}\n${c.sessions} session${c.sessions === 1 ? '' : 's'} · ${(c.minutes / 60).toFixed(1)} h`;
  return (
    <div class="chart">
      <div class="heat-scroll">
        <svg viewBox={`0 0 ${w} ${h}`} style={{ minWidth: `${w}px` }} role="img" aria-label={`Daily ${metric} over the last year`}>
          {months.map((m) => (
            <text x={left + m.col * (cell + gap)} y={11}>
              {m.label}
            </text>
          ))}
          {[1, 3, 5].map((r) => (
            <text x={0} y={top + r * (cell + gap) + cell - 2}>
              {dayNames[(r + weekStart) % 7]}
            </text>
          ))}
          {weeks.map((col, ci) =>
            col.map((c, ri) =>
              c.future ? null : (
                <rect
                  class={`heat-cell ${selected === c.key ? 'sel' : ''}`}
                  x={left + ci * (cell + gap)}
                  y={top + ri * (cell + gap)}
                  width={cell}
                  height={cell}
                  fill={HEAT[level(metric === 'sessions' ? c.sessions : c.minutes)]}
                  onClick={() => onSelect?.(c.key)}
                  {...tip(() => label(c))}
                />
              ),
            ),
          )}
        </svg>
      </div>
      <div class="legend" style={{ marginTop: 8, justifyContent: 'space-between' }}>
        <span class="muted">Hover a day for details, click it to see its sessions</span>
        <span>
          Less{' '}
          {HEAT.map((c) => (
            <i style={{ background: c, margin: '0 2px' }} />
          ))}{' '}
          More
        </span>
      </div>
    </div>
  );
}

// ---------- vertical bars ----------

export function Bars({
  data,
  height = 180,
  target,
  onSelect,
  selected,
}: {
  data: { label: string; key: string; value: number; tip: string }[];
  height?: number;
  target?: number; // dashed reference line (e.g. daily goal)
  onSelect?: (key: string) => void;
  selected?: string | null;
}) {
  const W = 640;
  const padL = 28;
  const padB = 22;
  const padT = 12;
  const max = Math.max(1, target ?? 0, ...data.map((d) => d.value));
  const nice = niceMax(max);
  const ih = height - padB - padT;
  const slot = (W - padL) / Math.max(1, data.length);
  const bw = Math.max(3, Math.min(30, slot * 0.7));
  const every = Math.ceil(data.length / 16);
  const y = (v: number) => padT + ih - (v / nice) * ih;
  return (
    <div class="chart">
      <svg viewBox={`0 0 ${W} ${height}`} role="img" aria-label="Bar chart">
        {[0, nice / 2, nice].map((t) => (
          <g>
            <line x1={padL} x2={W} y1={y(t)} y2={y(t)} stroke="var(--rule-2)" stroke-width={1} />
            <text x={padL - 6} y={y(t) + 4} text-anchor="end">
              {Number.isInteger(t) ? t : t.toFixed(1)}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = padL + i * slot + (slot - bw) / 2;
          const bh = (d.value / nice) * ih;
          const sel = selected === d.key;
          const hit = target != null && d.value >= target;
          return (
            <g {...tip(() => d.tip)} onClick={() => onSelect?.(d.key)} style={{ cursor: onSelect ? 'pointer' : 'default' }}>
              <rect x={padL + i * slot} y={padT} width={slot} height={ih} fill={sel ? 'var(--paper-2)' : 'transparent'} />
              {d.value > 0 && (
                <rect x={x} y={y(d.value)} width={bw} height={bh} fill={hit ? 'var(--signal-ink)' : 'var(--signal)'} />
              )}
              {i % every === 0 && (
                <text x={padL + i * slot + slot / 2} y={height - 6} text-anchor="middle">
                  {d.label}
                </text>
              )}
            </g>
          );
        })}
        {target != null && (
          <g>
            <line x1={padL} x2={W} y1={y(target)} y2={y(target)} stroke="var(--ink)" stroke-width={1.5} stroke-dasharray="4 4" />
            <text x={W} y={y(target) - 5} text-anchor="end" style={{ fill: 'var(--ink)' }}>
              goal {target}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}

function niceMax(v: number): number {
  if (v <= 4) return 4;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

// ---------- goal line chart ----------

export function GoalChart({
  points,
  now,
  current,
  target,
  deadline,
  pace30,
}: {
  points: { t: number; v: number }[];
  now: number;
  current: number;
  target: number;
  deadline: number;
  pace30: number;
}) {
  const W = 640;
  const H = 240;
  const padL = 40;
  const padR = 100;
  const padT = 16;
  const padB = 24;
  if (!points.length) return null;
  const t0 = points[0].t;
  const t1 = deadline;
  const projEnd = Math.round(current + pace30 * ((deadline - now) / 86400000));
  const vmax = niceMax(Math.max(target, projEnd) * 1.02);
  const x = (t: number) => padL + ((t - t0) / (t1 - t0)) * (W - padL - padR);
  const y = (v: number) => padT + (1 - v / vmax) * (H - padT - padB);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const years: number[] = [];
  for (let yr = new Date(t0).getUTCFullYear() + 1; Date.UTC(yr, 0, 1) < t1; yr++) years.push(yr);
  const onTrack = projEnd >= target;
  const [ly1, ly2] = spread([y(target), y(projEnd)], 16);
  return (
    <div class="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Lifetime sessions toward the goal">
        {[0, vmax / 2, vmax].map((t) => (
          <g>
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke="var(--rule-2)" />
            <text x={padL - 6} y={y(t) + 4} text-anchor="end">
              {t >= 1000 ? `${+(t / 1000).toFixed(1)}k` : t}
            </text>
          </g>
        ))}
        {years.map((yr) => (
          <g>
            <line x1={x(Date.UTC(yr, 0, 1))} x2={x(Date.UTC(yr, 0, 1))} y1={padT} y2={H - padB} stroke="var(--rule)" stroke-dasharray="2 3" />
            <text x={x(Date.UTC(yr, 0, 1))} y={H - 6} text-anchor="middle">
              {yr}
            </text>
          </g>
        ))}
        <line x1={x(now)} y1={y(current)} x2={x(deadline)} y2={y(target)} stroke="var(--ink)" stroke-width={1.5} stroke-dasharray="5 5" />
        <line
          x1={x(now)}
          y1={y(current)}
          x2={x(deadline)}
          y2={y(projEnd)}
          stroke={onTrack ? 'var(--up)' : 'var(--down)'}
          stroke-width={2}
          stroke-dasharray="1 4"
          stroke-linecap="round"
        />
        <path d={path} fill="none" stroke="var(--signal)" stroke-width={2.5} stroke-linejoin="round" />
        <rect x={x(now) - 4} y={y(current) - 4} width={8} height={8} fill="var(--signal)" stroke="var(--paper)" stroke-width={1.5} />
        <text x={x(now) - 10} y={y(current) - 10} text-anchor="end" style={{ fill: 'var(--ink)', fontWeight: 700 }}>
          {current.toLocaleString()} now
        </text>
        <text x={W - padR + 8} y={ly1 + 4} style={{ fill: 'var(--ink)' }}>
          goal {target.toLocaleString()}
        </text>
        <text x={W - padR + 8} y={ly2 + 4} style={{ fill: onTrack ? 'var(--up)' : 'var(--down)' }}>
          pace {projEnd.toLocaleString()}
        </text>
      </svg>
      <div class="legend" style={{ marginTop: 6 }}>
        <span>
          <i style={{ background: 'var(--signal)' }} />
          Your sessions
        </span>
        <span>
          <i style={{ background: 'var(--ink)' }} />
          Needed path (dashed)
        </span>
        <span>
          <i style={{ background: onTrack ? 'var(--up)' : 'var(--down)' }} />
          30-day pace (dotted)
        </span>
      </div>
    </div>
  );
}

function spread(ys: number[], minGap: number): number[] {
  const [a, b] = ys;
  if (Math.abs(a - b) >= minGap) return ys;
  const mid = (a + b) / 2;
  return a <= b ? [mid - minGap / 2, mid + minGap / 2] : [mid + minGap / 2, mid - minGap / 2];
}
