import { useEffect, useState } from 'preact/hooks';
import type { OwnerStats } from '../../../shared/types';
import { type OwnerMessage, api } from '../api';

const METRICS: [string, string][] = [
  ['visit_u', 'Visitors'],
  ['connect_u', 'Connected a key'],
  ['guest_u', 'Started as guest'],
  ['pick_u', 'Picked themselves'],
  ['invite_u', 'Invites created'],
];

/** Site owner only: anonymous usage counts. */
export function UsagePage() {
  const [s, setS] = useState<OwnerStats | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    api.ownerStats().then(setS).catch(() => setErr(true));
  }, []);
  if (err) return <div class="err">Only the site owner can see this page.</div>;
  if (!s) return <div class="loader" />;
  const sum = (k: string, days: number) => s.days.slice(0, days).reduce((a, d) => a + (d.metrics[k] ?? 0), 0);
  return (
    <div>
      <div class="label">Site owner · anonymous counts</div>
      <h1>Who uses Focus League</h1>
      <p class="lede">
        Unique visitors are counted per day without identifying anyone, so weekly totals add up daily uniques. {s.tracked} people are on tables,
        {` ${s.invites}`} invite link{s.invites === 1 ? ' is' : 's are'} on.
      </p>
      <div class="stat-grid">
        {METRICS.map(([k, label]) => (
          <div>
            <div class="label">{label}</div>
            <div class="n">{sum(k, 1)}</div>
            <div class="hint">today · {sum(k, 7)} in 7 days · {sum(k, 30)} in 30</div>
          </div>
        ))}
      </div>

      <div class="section">
        <div class="section-head">
          <h2>By day</h2>
        </div>
        <div class="scroll-x">
          <table class="data">
            <thead>
              <tr>
                <th>Day</th>
                {METRICS.map(([, l]) => (
                  <th class="r">{l}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {s.days.map((d) => (
                <tr>
                  <td>{d.day}</td>
                  {METRICS.map(([k]) => (
                    <td>{d.metrics[k] ?? 0}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {s.days.length === 0 && <p class="muted">No visits counted yet.</p>}
        </div>
      </div>

      <Inbox />

      <div class="section">
        <div class="section-head">
          <h2>Guests who picked themselves (30 days)</h2>
        </div>
        {s.picks.length ? (
          <table class="data">
            <tbody>
              {s.picks.map((p) => (
                <tr>
                  <td>{p.name || p.id}</td>
                  <td>{p.n}×</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p class="muted">Nobody yet.</p>
        )}
      </div>
    </div>
  );
}

function Inbox() {
  const [data, setData] = useState<{ messages: OwnerMessage[]; hidden: { id: string; name: string }[] } | null>(null);
  const load = () => api.ownerMessages().then(setData).catch(() => {});
  useEffect(() => {
    load();
  }, []);
  if (!data) return null;
  const KIND = { idea: 'Suggestion', remove: 'Remove me', other: 'Other' } as const;
  return (
    <>
      <div class="section">
        <div class="section-head">
          <h2>Inbox ({data.messages.length})</h2>
          <span class="hint">From the Contact page · deleted after 90 days</span>
        </div>
        {data.messages.length === 0 && <p class="muted">No messages yet.</p>}
        <ul class="timeline">
          {data.messages.map((m) => (
            <li style={{ gridTemplateColumns: '110px minmax(0,1fr) auto' }}>
              <span class={`tag ${m.kind === 'remove' ? 'no' : 'mid'}`}>{KIND[m.kind]}</span>
              <span>
                <div style={{ whiteSpace: 'pre-wrap' }}>{m.body || <i class="muted">(no message)</i>}</div>
                <div class="hint">
                  {new Date(m.created_at).toLocaleString('en-GB')}
                  {m.reply_to ? ` · reply to: ${m.reply_to}` : ''}
                  {m.person_id ? ` · picked: ${m.name || m.person_id}` : ''}
                </div>
              </span>
              <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                {m.kind === 'remove' && m.person_id && !m.hidden && (
                  <button class="btn danger" style={{ padding: '4px 10px' }} onClick={() => api.ownerHide(m.person_id!, true).then(load)}>
                    Remove {m.name || 'them'}
                  </button>
                )}
                {!!m.hidden && <span class="tag ok">removed</span>}
                <button class="btn quiet" style={{ padding: '4px 10px' }} onClick={() => api.ownerDeleteMessage(m.id).then(load)}>
                  Delete
                </button>
              </span>
            </li>
          ))}
        </ul>
      </div>
      {data.hidden.length > 0 && (
        <div class="section">
          <div class="section-head">
            <h2>Removed from boards</h2>
          </div>
          <ul class="timeline">
            {data.hidden.map((h) => (
              <li style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}>
                <span>{h.name}</span>
                <button class="btn quiet" style={{ padding: '4px 10px' }} onClick={() => api.ownerHide(h.id, false).then(load)}>
                  Show again
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
