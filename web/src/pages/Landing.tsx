import { ThemeButton } from '../theme';
import { useEffect, useState } from 'preact/hooks';
import type { LeagueInfo } from '../../../shared/types';
import { api } from '../api';
import { possessive, shortName } from '../prefs';
import { NamePicker } from './FindYourself';
import { FmError } from '../fm';
import type { Ctx } from '../main';

export function Promise_() {
  return (
    <div class="proof">
      <b>Your key never reaches our server.</b>
      <ul class="facts">
        <li>
          It's saved <b>only in this browser</b>, encrypted, and sent <b>only to Focusmate</b>. Your sessions and task titles are
          processed on your device. Nobody else can see them, <b>not even the owner of this site</b>.
        </li>
        <li>
          Focusmate's API is <b>read-only</b>: the key can't book, cancel, message or change anything.
        </li>
        <li>
          Don't take our word for it: see <a href="#/verify">how you can trust it</a>, or read <a href="#/privacy">privacy in plain words</a>.
        </li>
      </ul>
    </div>
  );
}

export function ConnectForm({ ctx, onDone, cta = 'Connect' }: { ctx: Ctx; onDone: () => void; cta?: string }) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await ctx.connect(key.trim());
      setKey('');
      onDone();
    } catch (e) {
      setErr(
        e instanceof FmError && (e.status === 401 || e.status === 403)
          ? "Focusmate didn't accept that key. Copy it again from your Focusmate settings."
          : e instanceof FmError && e.status === 0
            ? "Couldn't reach Focusmate. Check your connection."
            : 'Something went wrong. Try again.',
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit}>
      <div class="field">
        <label for="key">Focusmate API key</label>
        <div class="row" style={{ gap: 8 }}>
          <input
            id="key"
            class="input"
            type="password"
            autoComplete="off"
            spellcheck={false}
            placeholder="Paste your key"
            value={key}
            onInput={(e) => setKey((e.target as HTMLInputElement).value)}
          />
          <button class="btn solid" style={{ flex: '0 0 auto' }} disabled={busy || key.trim().length < 16} type="submit">
            {busy ? 'Checking…' : cta}
          </button>
        </div>
        <div class="hint">
          Find it on your{' '}
          <a href="https://www.focusmate.com/profile/edit-p" target="_blank" rel="noopener noreferrer">
            Focusmate settings page
          </a>{' '}
          under "API key".
        </div>
      </div>
      {err && <div class="err">{err}</div>}
    </form>
  );
}

export function Landing({ ctx, notice, onReady }: { ctx: Ctx; notice: string | null; onReady: () => void }) {
  const [info, setInfo] = useState<LeagueInfo | null>(null);
  const [failed, setFailed] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const loadInfo = () => {
    setFailed(false);
    api.league('public').then(setInfo).catch(() => setFailed(true));
  };
  useEffect(loadInfo, []);
  useEffect(() => {
    if (!failed) return;
    const t = setTimeout(loadInfo, 8000); // keep trying by itself
    return () => clearTimeout(t);
  }, [failed]);
  const join = async (personId: string | null) => {
    if (!info) return;
    await ctx.setJoined([...ctx.joined.filter((j) => j.code !== 'public'), { code: 'public', info, personId, asked: true }]);
    ctx.setLeagueKey('public');
    if (personId) api.ping('pick', personId);
    api.ping('guest');
    onReady();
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
        {notice && <div class="err">{notice}</div>}
        {ctx.owner && (
          <div class="note">
            You're signed in as the site owner. <a href="#/usage">Open the owner page</a> (usage stats and inbox).
          </div>
        )}
        <div class="label">Free · no sign-up · made by a volunteer</div>
        <h1 class="display">Race your Focusmate friends.</h1>
        <p class="lede">
          A live leaderboard for Focusmate sessions: today, this week, this month, this year and all time. Win days and weeks, collect achievements, and
          see how close you are to the person above you.
        </p>

        <div class="step">
          <div class="step-n">1</div>
          <div>
            <h2>Find yourself</h2>
            <p class="muted" style={{ margin: '6px 0 12px' }}>
              {info
                ? `The main league is a public table of ${info.ids.length} Focusmate members, the favorites of ${shortName(info.ownerName)}. Type your Focusmate name and tap yourself.`
                : failed
                  ? "Couldn't load the main table."
                  : 'Loading the main table…'}
              {failed && (
                <>
                  {' '}
                  <button class="linkish" onClick={loadInfo}>
                    Try again
                  </button>
                </>
              )}
            </p>
            {info && <NamePicker ctx={ctx} info={info} onPick={join} hint="Not one of them? Look around anyway, or add your key below to race your own favorites." />}
            {info && (
              <button class="linkish" style={{ marginTop: 12 }} onClick={() => join(null)}>
                Not on the list? Look around anyway
              </button>
            )}
          </div>
        </div>

        <div class="step">
          <div class="step-n opt">2</div>
          <div>
            <h2>
              Want more? Add your Focusmate key <span class="muted">(optional)</span>
            </h2>
            <ul class="facts">
              <li>
                <b>Your own league</b> made of <b>your</b> Focusmate favorites, updated automatically.
              </li>
              <li>
                <b>Full stats:</b> streaks, a year heatmap, missed sessions, your best hours, and exact dates for your achievements.
              </li>
              <li>Everything else works without it. Skip this if you like.</li>
            </ul>
            {showKey ? (
              <div style={{ marginTop: 14 }}>
                <ConnectForm ctx={ctx} onDone={onReady} />
                <Promise_ />
              </div>
            ) : (
              <button class="btn quiet" style={{ marginTop: 14 }} onClick={() => setShowKey(true)}>
                Add my key
              </button>
            )}
            {!showKey && (
              <p class="hint" style={{ marginTop: 10 }}>
                Safe by design: your key is saved only in your browser and sent only to Focusmate. <a href="#/verify">How we guarantee it</a>
              </p>
            )}
          </div>
        </div>
      </div>
      <footer class="footer">
        <span>Free forever · no ads · no sign-up · a volunteer project, not affiliated with Focusmate</span>
        <span>
          <a href="#/contact">Contact</a> · <a href="#/privacy">Privacy</a> · <a href="#/verify">Verify</a>
        </span>
      </footer>
    </div>
  );
}
