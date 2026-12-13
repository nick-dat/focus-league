import { useEffect, useState } from 'preact/hooks';
import { api } from '../api';
import type { Ctx } from '../main';
import { type MyInvite, type Prefs, loadMyInvite, possessive, saveMyInvite, shortName } from '../prefs';
import { ConnectForm, Promise_ } from './Landing';

export function SettingsPage({ ctx }: { ctx: Ctx }) {
  return (
    <div style={{ maxWidth: 660 }}>
      {ctx.member ? <MemberSettings ctx={ctx} /> : <GuestSettings ctx={ctx} />}
      {ctx.joined.length > 0 && <Leagues ctx={ctx} />}
      <RejoinMain ctx={ctx} />
      {ctx.owner && <OwnerSection ctx={ctx} />}
      <Device ctx={ctx} />
    </div>
  );
}

const linkFor = (code: string) => `${location.origin}/#/join/${code}`;

function InviteSection({ ctx }: { ctx: Ctx }) {
  const m = ctx.member!;
  const [inv, setInv] = useState<MyInvite | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    loadMyInvite().then((i) => setInv(i ?? null));
  }, []);

  const create = async () => {
    setBusy(true);
    setErr(null);
    try {
      if (inv) await api.deleteInvite(inv.manage); // if this fails, stop: the old link must not stay on unnoticed
      const r = await api.createInvite(m.user.id, shortName(m.user.name), m.favorites, ctx.tz, ctx.prefs.weekStart);
      const next = { code: r.code, manage: r.manage };
      await saveMyInvite(next);
      setInv(next);
      api.ping('invite');
    } catch (e) {
      const m = e instanceof Error ? e.message : '';
      setErr(m.length > 20 ? m : "Couldn't create a link right now. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };
  const off = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api.deleteInvite(inv?.manage ?? null);
      await saveMyInvite(null);
      setInv(null);
    } catch {
      setErr("Couldn't turn the link off. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    if (!inv) return;
    try {
      await navigator.clipboard.writeText(linkFor(inv.code));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setErr("Couldn't copy automatically. Select the link and copy it.");
    }
  };

  return (
    <div class="section">
      <div class="section-head">
        <h2>Invite friends</h2>
      </div>
      <p style={{ marginTop: 0 }}>
        Anyone with your link sees your league's table and can pick themselves on it, without a key. Creating a link stores your
        league's public member list and your public Focusmate name on our server until you turn it off.
      </p>
      {inv ? (
        <>
          <div class="row" style={{ gap: 8 }}>
            <input class="input mono" readOnly value={linkFor(inv.code)} onFocus={(e) => (e.target as HTMLInputElement).select()} aria-label="Invite link" />
            <button class="btn solid" style={{ flex: '0 0 auto' }} onClick={copy}>
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <div class="row" style={{ gap: 8, marginTop: 10 }}>
            <button class="btn quiet" style={{ flex: '0 0 auto' }} disabled={busy} onClick={create}>
              New link
            </button>
            {ctx.owner?.id === m.user.id ? null : (
              <button class="btn danger" style={{ flex: '0 0 auto' }} disabled={busy} onClick={off}>
                Turn off
              </button>
            )}
          </div>
          <p class="hint">
            "New link" stops the old one working. Everyone who joined with it needs the new one.
            {ctx.owner?.id === m.user.id ? ' Your league is also the main table everyone sees, so it can only be replaced, not turned off.' : ''}
          </p>
        </>
      ) : inv === null ? (
        <button class="btn solid" disabled={busy} onClick={create}>
          Create an invite link
        </button>
      ) : null}
      {ctx.owner?.invite && ctx.owner.id === m.user.id && !inv && inv !== undefined && (
        <p class="hint">Your earlier invite link is still on. Create a new one here to see and copy it (the old one then stops working).</p>
      )}
      {err && <div class="err">{err}</div>}
    </div>
  );
}

function MemberSettings({ ctx }: { ctx: Ctx }) {
  const m = ctx.member!;
  const [form, setForm] = useState<Prefs>(ctx.prefs);
  const [saved, setSaved] = useState(false);
  const set = (k: keyof Prefs) => (e: Event) => {
    const el = e.target as HTMLInputElement;
    setSaved(false);
    setForm({ ...form, [k]: el.type === 'checkbox' ? el.checked : el.type === 'number' || k === 'weekStart' ? Number(el.value) : el.value });
  };
  const save = (e: Event) => {
    e.preventDefault();
    ctx.setPrefs({
      ...form,
      goalTarget: Math.max(1, Math.round(form.goalTarget) || 1),
      dailySessions: Math.min(48, Math.max(1, Math.round(form.dailySessions) || 1)),
      dailyMinutes: Math.max(5, Math.round(form.dailyMinutes) || 5),
      goalDate: /^\d{4}-\d{2}-\d{2}$/.test(form.goalDate) ? form.goalDate : ctx.prefs.goalDate,
    });
    setSaved(true);
  };

  return (
    <>
      <div class="label">Connected on this device</div>
      <h1>{m.user.name.trim()}</h1>

      <InviteSection ctx={ctx} />

      <form class="section" onSubmit={save}>
        <div class="section-head">
          <h2>Preferences</h2>
          <span class="hint">Saved on this device</span>
        </div>
        <label class="check field">
          <input type="checkbox" checked={form.goalEnabled} onChange={set('goalEnabled')} />
          <span>
            <b>Track a goal</b>
            <div class="hint">Adds a Goal page, a daily target line on your charts, and a goal-day streak.</div>
          </span>
        </label>
        {form.goalEnabled && (
          <>
            <div class="row">
              <div class="field">
                <label for="gt">Lifetime sessions</label>
                <input id="gt" class="input" type="number" min={1} value={form.goalTarget} onInput={set('goalTarget')} />
              </div>
              <div class="field">
                <label for="gd">By</label>
                <input id="gd" class="input" type="date" value={form.goalDate} onInput={set('goalDate')} />
              </div>
            </div>
            <div class="row">
              <div class="field">
                <label for="ds">Daily sessions</label>
                <input id="ds" class="input" type="number" min={1} max={48} value={form.dailySessions} onInput={set('dailySessions')} />
              </div>
              <div class="field">
                <label for="dm">…or daily minutes</label>
                <input id="dm" class="input" type="number" min={5} step={5} value={form.dailyMinutes} onInput={set('dailyMinutes')} />
              </div>
            </div>
          </>
        )}
        <div class="field" style={{ maxWidth: 240 }}>
          <label for="ws">Week starts on</label>
          <select id="ws" class="input" value={form.weekStart} onChange={set('weekStart')}>
            <option value={1}>Monday</option>
            <option value={0}>Sunday</option>
            <option value={6}>Saturday</option>
          </select>
        </div>
        <button class="btn solid" type="submit">
          Save
        </button>
        {saved && <span class="ok-msg" style={{ marginLeft: 12 }}>Saved</span>}
      </form>

      <div class="section">
        <div class="section-head">
          <h2>API key</h2>
        </div>
        <p style={{ marginTop: 0 }}>If you made a new key in Focusmate, paste it here. It replaces the one saved on this device.</p>
        <ConnectForm ctx={ctx} cta="Replace key" onDone={() => {}} />
      </div>
    </>
  );
}

function GuestSettings({ ctx }: { ctx: Ctx }) {
  const g = ctx.guest;
  const pickAgain = async () => {
    if (!g) return;
    ctx.setSpectator(false);
    await ctx.setJoined(ctx.joined.map((j) => (j.code === g.code ? { ...j, personId: null, asked: false } : j)));
    location.hash = '#/';
  };
  return (
    <>
      <div class="label">Guest{g ? ` in ${possessive(g.info.ownerName)} league` : ''}</div>
      <h1>Settings</h1>
      {g && (
        <div class="section">
          <div class="section-head">
            <h2>Who you are</h2>
          </div>
          <button class="btn quiet" onClick={pickAgain}>
            {g.personId ? 'Pick someone else' : 'Pick yourself'}
          </button>
        </div>
      )}
      <div class="section">
        <div class="section-head">
          <h2>Connect your key (optional)</h2>
        </div>
        <p style={{ marginTop: 0 }}>Adds your own league from your favorites, plus streaks, a heatmap, missed sessions and your best hours.</p>
        <ConnectForm ctx={ctx} onDone={() => (location.hash = '#/stats')} />
        <Promise_ />
      </div>
    </>
  );
}

function RejoinMain({ ctx }: { ctx: Ctx }) {
  if (!ctx.member || ctx.joined.some((j) => j.code === 'public') || !localStorage.getItem('fl.leftPublic')) return null;
  const rejoin = async () => {
    const info = await api.league('public').catch(() => null);
    if (!info) return;
    localStorage.removeItem('fl.leftPublic');
    await ctx.setJoined([...ctx.joined, { code: 'public', info, personId: null }]);
  };
  return (
    <div class="section">
      <div class="section-head">
        <h2>Main league</h2>
      </div>
      <button class="btn quiet" onClick={rejoin}>
        Rejoin the main league
      </button>
    </div>
  );
}

function Leagues({ ctx }: { ctx: Ctx }) {
  const leave = async (code: string) => {
    const j = ctx.joined.find((x) => x.code === code);
    const last = !ctx.member && ctx.joined.length <= 1;
    if (!confirm(`Leave ${j ? possessive(j.info.ownerName) : 'this'} league?${last ? ' It is your only league, so this also clears this device.' : ' You can join again later.'}`)) return;
    if (code === 'public') localStorage.setItem('fl.leftPublic', '1');
    await ctx.setJoined(ctx.joined.filter((j) => j.code !== code));
    if (!ctx.member && ctx.joined.length <= 1) await ctx.forget();
  };
  return (
    <div class="section">
      <div class="section-head">
        <h2>Leagues you joined</h2>
      </div>
      <ul class="results">
        {ctx.joined.map((j) => (
          <li>
            <div class="row" style={{ alignItems: 'center', padding: '10px 4px', borderBottom: '1px solid var(--rule-2)' }}>
              <span>
                <b>{possessive(j.info.ownerName)} league</b> <span class="muted">· {j.info.ids.length === 1 ? '1 person' : `${j.info.ids.length} people`}</span>
              </span>
              <button class="btn quiet" style={{ flex: '0 0 auto' }} onClick={() => leave(j.code)}>
                Leave
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function OwnerSection({ ctx }: { ctx: Ctx }) {
  return (
    <div class="section">
      <div class="section-head">
        <h2>Site owner</h2>
      </div>
      <p style={{ marginTop: 0 }}>You're signed in as the owner of this site on this browser.</p>
      <div class="row" style={{ gap: 8 }}>
        <a class="btn solid" style={{ flex: '0 0 auto' }} href="#/usage">
          Usage stats
        </a>
        <button
          class="btn quiet"
          style={{ flex: '0 0 auto' }}
          onClick={async () => {
            await api.ownerLogout().catch(() => {});
            ctx.setOwner(null);
          }}
        >
          Sign out as owner
        </button>
      </div>
    </div>
  );
}

function Device({ ctx }: { ctx: Ctx }) {
  const [confirm, setConfirm] = useState(false);
  const [failed, setFailed] = useState(false);
  const go = async (force: boolean) => {
    try {
      await ctx.forget(force);
    } catch {
      setFailed(true);
    }
  };
  return (
    <div class="section">
      <div class="section-head">
        <h2>This device</h2>
      </div>
      <p style={{ marginTop: 0 }}>
        Your key, sessions and settings are stored only in this browser. Forgetting removes all of it from this device. Your Focusmate
        account isn't touched.
      </p>
      {confirm ? (
        <div class="row" style={{ gap: 8 }}>
          <button class="btn danger" style={{ flex: '0 0 auto' }} onClick={() => go(false)}>
            Yes, forget everything here
          </button>
          <button class="btn quiet" style={{ flex: '0 0 auto' }} onClick={() => setConfirm(false)}>
            Cancel
          </button>
        </div>
      ) : (
        <button class="btn danger" onClick={() => setConfirm(true)}>
          Forget this device
        </button>
      )}
      {failed && (
        <div class="err" style={{ marginTop: 12 }}>
          Couldn't turn off your invite link first (it can only be turned off from this device). Check your connection and try again, or{' '}
          <button class="linkish" onClick={() => go(true)}>
            forget anyway
          </button>{' '}
          (the link then stays on until nobody has opened it for 90 days).
        </div>
      )}
    </div>
  );
}
