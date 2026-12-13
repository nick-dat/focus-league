import { useEffect, useState } from 'preact/hooks';
import { SOURCE_URL } from '../config';

export function PrivacyPage() {
  return (
    <div class="prose">
      <div class="label">Privacy</div>
      <h1>Your key never reaches our server.</h1>
      <p>
        Focus League is built so that the people who run it <b>cannot</b> see your Focusmate key, your sessions or your task titles. That's
        not a policy we promise to follow; the site simply never receives them. You can <a href="#/verify">check this yourself</a>.
      </p>

      <h2>What stays on your device</h2>
      <ul>
        <li>
          <b>Your API key.</b> Saved only in this browser (IndexedDB), encrypted with an AES-256 key the browser generates and marks
          non-exportable. It is sent only to <code>api.focusmate.com</code>.
        </li>
        <li>
          <b>Your sessions, task titles, partners and missed sessions.</b> Your browser downloads them straight from Focusmate and works out
          every statistic locally.
        </li>
        <li>
          <b>Your settings</b> (goal, week start) and the leagues you joined.
        </li>
      </ul>

      <h2>What our server receives</h2>
      <ul>
        <li>
          To draw a table, the <b>public Focusmate IDs</b> of the people on it (in sorted order), your time zone and week start. It looks
          up their public names and lifetime session counts, the same numbers any Focusmate user can see. It doesn't store which list came
          from whom: times it keeps about people are blurred with random noise so one request can't be pieced back together.
        </li>
        <li>
          Your IP address, like any website. It is never stored as is: rate limits and the visitor count use a hash of it made with a
          random salt that is replaced every day, and those hashes are deleted within a day.
        </li>
      </ul>

      <h2>What our server stores</h2>
      <ul>
        <li>
          Public names and lifetime session counts of people on tables, with snapshots of those counts over time. People nobody has viewed
          for 30 days are removed (people in an active invite link are kept while the link is on).
        </li>
        <li>
          <b>Final standings of shared leagues</b> (the main league and invite-link leagues): places and session counts after each day,
          week and month, and the dates when people's public counts passed milestones like 1,000 sessions. These power the Achievements
          page. Your own favorites league isn't stored, so its results aren't either.
        </li>
        <li>
          <b>Messages you send on the Contact page</b>, readable only by the site owner and deleted after 90 days.
        </li>
        <li>
          <b>Invite links, only if you create one:</b> your public Focusmate ID and name, the public IDs in your league, and when the link
          was made and last opened. Kept until you turn the link off, or until nobody has opened it for 90 days. The link itself is stored
          only as a hash.
        </li>
        <li>
          <b>Anonymous usage counts:</b> how many browsers visited, connected a key, joined through an invite or created one, per day.
          When a guest picks who they are on an invite table, that public name is counted for that day (kept 30 days).
        </li>
      </ul>

      <p>
        Public counts are public: anyone can see any Focusmate member's name and lifetime count through Focusmate's own API, and through
        this site's tables. The main table, open to everyone, is the site owner's Focusmate favorites.
      </p>

      <h2>The one exception: the site owner</h2>
      <p>
        The site owner's own key is stored as an encrypted Cloudflare secret, which can't be read back from Cloudflare's dashboard. Only the
        site's scheduled job uses it: to look up public session counts and to watch the owner's own sessions for misses (it keeps only
        session times, not who they were with). No other user's key is ever stored.
      </p>

      <h2>Deleting your data</h2>
      <p>
        Settings → <b>Forget this device</b> removes everything from your browser and turns off your invite link. Turning off your invite
        link deletes it from the server; if that fails, the site tells you.
        You can also make a new key in Focusmate at any time, which stops the old one working everywhere.
      </p>

      <h2>Before December 2026</h2>
      <p>
        An earlier version stored keys encrypted on the server. All of it, including the encryption secret, was deleted on 13 December
        2026. The database provider's automatic backups expire within 30 days.
      </p>

      <h2>As with any website</h2>
      <p>
        You are trusting the code we serve.{' '}
        {SOURCE_URL ? (
          <>
            That's why it's <a href={SOURCE_URL}>open source</a>, and why the <a href="#/verify">Verify</a> page shows how to confirm the
            live site runs exactly that code.
          </>
        ) : (
          <>
            The <a href="#/verify">Verify</a> page shows how to watch what the site sends, so you can check the claims above yourself.
          </>
        )}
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
      <div class="label">Verify</div>
      <h1>Check it yourself in one minute.</h1>
      <p>You don't have to trust us. Here's how to confirm your key and sessions never reach our server.</p>

      <h2>1. Watch the traffic</h2>
      <ol>
        <li>
          Open your browser's developer tools (<code>F12</code>, or <code>Cmd+Option+I</code> on a Mac) and choose the <b>Network</b> tab.
        </li>
        <li>Connect your key on this site (or just use it).</li>
        <li>
          Press <code>Ctrl+F</code> (<code>Cmd+F</code>) inside the Network panel and search for your key. It appears only in requests to{' '}
          <code>api.focusmate.com</code>.
        </li>
        <li>
          Click any request to <code>/api/…</code> on this site and open <b>Payload</b>: you'll see only public IDs, a period and a time zone.
        </li>
      </ol>

      <h2>2. Your browser enforces it</h2>
      <p>
        This site's security policy tells your browser which servers the page may contact in the background. Your browser blocks every
        other destination:
      </p>
      <div class="proof mono" style={{ fontSize: 13, wordBreak: 'break-all' }}>
        {connect ?? 'loading…'}
      </div>
      <p>
        <code>'self'</code> is this site's own <code>/api</code>, which never receives the key (see step 1).
      </p>

      {SOURCE_URL && <h2>3. Read the code, and check it's the code running</h2>}
      {SOURCE_URL && (
        <>
          <p>
            All code is <a href={SOURCE_URL}>public</a>. The key is handled in <code>web/src/vault.ts</code> (storage) and{' '}
            <code>web/src/fm.ts</code> (the only code that sends it, to Focusmate).
          </p>
          <p>
            Each file this page loads is named after a fingerprint (hash) of its exact contents. Build the published code yourself (
            <code>npm ci &amp;&amp; npm run build</code>) and you get the same names. Different code would give different names.
          </p>
          <div class="proof mono" style={{ fontSize: 13 }}>
            {assets.map((a) => (
              <div>{a}</div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
