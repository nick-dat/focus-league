import { useEffect, useState } from 'preact/hooks';
import { SOURCE_URL } from '../config';

export function PrivacyPage() {
  return (
    <div class="prose">
      <div class="label">Privacy · updated 13 December 2026</div>
      <h1>Privacy, in plain words.</h1>
      <ul class="facts big-facts">
        <li>
          <b>Your Focusmate key and your sessions stay in your browser.</b> We never receive them.
        </li>
        <li>The tables show public Focusmate names and session counts, the same numbers any Focusmate member can already see.</li>
        <li>No ads, no tracking cookies, nothing sold. A free, non-commercial volunteer project.</li>
        <li>
          Don't want to be on the tables? <a href="#/contact">Tell us</a> and you'll be removed.
        </li>
      </ul>

      <h2>Who runs this</h2>
      <p>
        Focus League is a free, non-commercial project run by Nick, a Focusmate member, in his spare time. It is not affiliated with Focusmate.
        Contact: the <a href="#/contact">Contact page</a>.
      </p>

      <h2>What we process, and why</h2>
      <ul>
        <li>
          <b>Public Focusmate names and lifetime session counts</b> of people on the tables, with their history (counts over time, final
          places, milestones), to run the leaderboards and achievements. We do this in our legitimate interest in running a community
          leaderboard (Art. 6(1)(f) GDPR), using only information Focusmate already shows its members. You can object at any time.
        </li>
        <li>
          <b>If you add your key:</b> it is stored and used only in your browser, which talks to Focusmate directly. We never receive your
          key, your sessions or your task titles.
        </li>
        <li>
          <b>If you create an invite link:</b> your public Focusmate name and the list of people in your league.
        </li>
        <li>
          <b>If you write to us:</b> your message and the reply address you give.
        </li>
        <li>
          <b>Technical data:</b> your IP address, briefly, for security and rate limits, and an anonymous daily visitor count. No tracking
          cookies; the only cookie is a sign-in cookie for the site owner.
        </li>
      </ul>

      <h2>Where it's stored, and for how long</h2>
      <ul>
        <li>The site and its database run on Cloudflare, which acts as our processor.</li>
        <li>Counts of people nobody has viewed for 30 days are deleted. Achievement history is kept until you ask us to remove it.</li>
        <li>Invite links: until turned off, or after 90 days unused. Messages: 90 days.</li>
      </ul>

      <h2>Your rights</h2>
      <p>
        You can ask to see, correct or delete your data, or object to its use, through the <a href="#/contact">Contact page</a>. You can also
        complain to a data protection authority. With a key, Settings → <b>Forget this device</b> removes everything from your browser.
      </p>

      <p class="hint">
        Want to check our claims? See <a href="#/verify">how you can trust it</a>
        {SOURCE_URL ? (
          <>
            {' '}
            or read the <a href={SOURCE_URL}>source code</a>
          </>
        ) : null}
        .
      </p>
    </div>
  );
}

export function VerifyPage() {
  const [csp, setCsp] = useState<string | null>(null);
  const assets = [...document.querySelectorAll('script[src], link[rel="stylesheet"]')]
    .map((el) => (el.getAttribute('src') || el.getAttribute('href') || '').replace(location.origin, ''))
    .filter((s) => s.startsWith('/assets/'));
  useEffect(() => {
    fetch('/', { cache: 'no-store' })
      .then((r) => setCsp(r.headers.get('content-security-policy')))
      .catch(() => {});
  }, []);
  const connect = csp?.split(';').find((d) => d.trim().startsWith('connect-src'))?.trim();

  return (
    <div class="prose">
      <div class="label">Trust</div>
      <h1>How you can trust it.</h1>
      <p>You don't have to take our word that your key never reaches us. Three things guarantee it:</p>

      <div class="trust">
        <div>
          <b>1. Your browser blocks it.</b>
          <p>The site tells your browser it may only talk to Focusmate and to itself. Anything else is blocked by the browser, not by us.</p>
        </div>
        <div>
          <b>2. The code is public.</b>
          <p>
            Anyone can read exactly what the site does with your key.{' '}
            {SOURCE_URL ? <a href={SOURCE_URL}>See the code on GitHub</a> : 'The code is being published.'}
          </p>
        </div>
        <div>
          <b>3. The live site is that code.</b>
          <p>Every file's name is a fingerprint of its contents. GitHub builds the public code and gets the same names as this site.</p>
        </div>
      </div>

      <details class="tech">
        <summary>For the technical: check it yourself</summary>
        <ol>
          <li>
            Open developer tools (<code>F12</code>), choose <b>Network</b>, connect your key, then search the panel for your key (
            <code>Ctrl+F</code>). It appears only in requests to <code>api.focusmate.com</code>.
          </li>
          <li>
            The browser's allowed destinations: <code>{connect ?? '…'}</code>
          </li>
          <li>
            Files this page runs (compare with the latest build on {SOURCE_URL ? <a href={`${SOURCE_URL}/actions`}>GitHub Actions</a> : 'GitHub'}
            ):{' '}
            {assets.map((a) => (
              <code style={{ marginRight: 6 }}>{a.replace('/assets/', '')}</code>
            ))}
          </li>
          <li>
            The key is handled in <code>web/src/vault.ts</code> (storage) and <code>web/src/fm.ts</code> (the only code that sends it).
          </li>
        </ol>
      </details>
    </div>
  );
}
