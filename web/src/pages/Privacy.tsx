import { useEffect, useState } from 'preact/hooks';
import { SOURCE_URL } from '../config';

const PRIVACY_UPDATED = '2 January 2027';
const TERMS_UPDATED = '13 December 2026';

function Contact({ children = 'Contact page' }: { children?: string }) {
  return <a href="#/contact">{children}</a>;
}

export function PrivacyPage() {
  return (
    <div class="prose legal">
      <div class="label">Privacy Policy · last updated {PRIVACY_UPDATED}</div>
      <h1>Privacy Policy</h1>

      <div class="summary">
        <b>In short</b>
        <ul class="facts big-facts">
          <li>
            <b>Your Focusmate API key, your sessions and your task titles never reach our servers.</b> If you add a key, it is stored and used
            only in your own browser.
          </li>
          <li>
            About people shown on the tables, our servers hold only their Focusmate user ID, display name, time zone and session count, when that
            count changed, and figures derived from it.
          </li>
          <li>No accounts, no advertising, no tracking cookies, no analytics services, and no data is sold or shared for marketing.</li>
          <li>
            <b>You can object at any time:</b> anyone shown on a table can ask to be removed through the <Contact />, without giving a reason.
          </li>
        </ul>
      </div>

      <h2>1. Who we are</h2>
      <p>
        Focus League (“Focus League”, “we”, “us”) is an independent, free and non-commercial website that shows leaderboards and personal
        statistics for members of Focusmate. Focus League is the controller of the personal data described in this policy. You can reach us
        through the <Contact />.
      </p>
      <p>
        Focus League is <b>not affiliated with, endorsed by or operated by Focusmate Inc.</b> “Focusmate” is a trademark of Focusmate Inc. and
        is used here only to identify the service this site works with.
      </p>

      <h2>2. What this policy covers</h2>
      <p>
        This policy covers the website focus-league.focus-league.workers.dev and its server. It does not cover Focusmate itself: when your
        browser talks to Focusmate, Focusmate's own privacy policy applies.
      </p>
      <p>
        We follow the EU and UK General Data Protection Regulations (GDPR), which are referred to below, and we give the rights in section 8 to
        everyone, wherever they live.
      </p>

      <h2>3. Personal data we process</h2>

      <h3>3.1 People on the tables</h3>
      <ul>
        <li>
          <b>What:</b> the Focusmate user ID, public display name, time zone and lifetime session count of each person on, or requested for, a table;
          the times at which that count changed (to within about five minutes); and figures derived from it: daily, weekly, monthly and yearly counts,
          the final places of shared leagues after each day, week and month, and the dates on which session milestones were reached.
        </li>
        <li>
          <b>How people come to be on a table:</b> the main table lists the Focusmate members the site owner has marked as favourites. Other
          tables list the favourites of the member who views them, or of the member who created the invite link. The Focusmate IDs come from
          those members; the display name, time zone and session count are then retrieved from Focusmate's API using the site owner's API key.
          The time zone is used only to start each person's day, week and month at their own midnight. It is never shown to other people.
        </li>
        <li>
          <b>What we never receive:</b> the sessions, partners, schedules or task titles of visitors or of people on the tables. The only
          exception is the site owner's own Focusmate account: the server reads the owner's own sessions, to keep the main table in line with
          the owner's favourites and to keep the owner's personal statistics.
        </li>
        <li>
          <b>Purpose:</b> to show leaderboards, rankings and achievements.
        </li>
        <li>
          <b>Legal basis:</b> our legitimate interest, and that of the members who use the tables, in running a free community leaderboard
          (Article 6(1)(f) GDPR). The information is limited to a display name, a time zone and a session count that Focusmate makes available to its
          members through its API. We show the name and count, and daily, weekly, monthly and yearly figures derived from it, to anyone who opens a table. It contains
          no sensitive data and no session content, is not used for advertising, profiling or automated decisions, and anyone can object and
          be removed at any time (section 8).
        </li>
      </ul>
      <p>
        Because this information is not collected from the people concerned, this policy also serves as the notice required by Article 14
        GDPR. We hold no contact details for the people on the tables, so individual notice is impossible or would require disproportionate effort (Article 14(5)(b)); the notice is
        therefore published here.
      </p>

      <h3>3.2 If you add your Focusmate API key</h3>
      <p>
        Your key is stored only in your browser, encrypted, and is sent only to Focusmate (api.focusmate.com). Your sessions, partners and task
        titles are downloaded by your browser directly from Focusmate and processed only on your device. <b>We do not receive, store or have
        any access to your key or this data.</b>
      </p>
      <p>
        To show your tables, your browser sends our server the Focusmate IDs of the people on them (yours included, unmarked), with your
        choice of first day of the week. The server does not store the list or connect it to you; IDs it does not yet know are added, individually, to
        the set of people whose public count it tracks (section 3.1).
      </p>

      <h3>3.3 If you create an invite link</h3>
      <p>
        We store your Focusmate ID and public display name, the list of Focusmate IDs in your league, its time zone and first day of the week,
        and the dates the link was created, changed and last opened, so that people with the link can see the league. The link code and its
        management token are stored only as one-way hashes.
      </p>

      <h3>3.4 If you use the site without a key and pick yourself on a table</h3>
      <p>
        We count, per day, how many times each person on a table was picked, so that the site owner can see how the site is used. Your choice
        is also remembered in your own browser.
      </p>

      <h3>3.5 If you contact us</h3>
      <p>
        We store your message, the topic you chose, the reply address you choose to give and, for removal requests, the Focusmate ID you picked
        on a table or connected with your key (if any), in order to answer you and to handle your request.
      </p>

      <h3>3.6 Technical data</h3>
      <ul>
        <li>
          <b>IP address:</b> used to protect the site against abuse and to apply rate limits, and processed by Cloudflare as part of delivering
          the site. We do not write the IP address itself to our database or to logs; per-request logging is turned off. For rate limits and
          daily visitor counts we store only a one-way hash of your IP address, in most cases combined with your browser's user-agent string, made with a random value
          that is replaced every day. These hashes are deleted within a day.
        </li>
        <li>
          <b>Anonymous usage counts:</b> what remains are totals per day (UTC) of visitors and of how many used each main feature (connecting a
          key, opening or creating an invite link, picking a name). These totals cannot be linked to anyone.
        </li>
        <li>
          <b>Cookies:</b> we use no cookies for visitors. The only cookie is a strictly necessary sign-in cookie for the site owner.
        </li>
      </ul>
      <p>
        The legal basis for 3.2 to 3.6 and for the removal list (section 8) is our legitimate interest in running the site securely and responding to you (Article 6(1)(f) GDPR)
        and, for requests under data protection law, our legal obligation to respond to them (Article 6(1)(c) GDPR).
      </p>

      <h2>4. Data stored in your browser</h2>
      <p>
        The site stores data in your own browser (local storage, session storage and IndexedDB), used only to make the site work: your
        encrypted key, your Focusmate profile and a copy of your sessions and your partners' names, the leagues and invite links you opened or
        created, the last tables you looked at, your goals and display preferences, and who you picked on a table. None of it is used for tracking or sent to us, except as
        described in section 3. Settings → <b>Forget this device</b> deletes all of it, as does clearing your browser's site data.
      </p>

      <h2>5. Who receives data</h2>
      <ul>
        <li>
          <b>Cloudflare, Inc.</b> hosts the website, its database and a ready-made copy of the tables and their recorded results, and acts as our processor. Cloudflare processes data in the United States
          and other countries under its Data Processing Addendum (cloudflare.com/dpa), which includes the European Commission's Standard
          Contractual Clauses.
        </li>
        <li>
          <b>Focusmate Inc.</b> receives requests from your browser if you add your key, under Focusmate's own terms and privacy policy. Our
          server also asks Focusmate's API for the public name, time zone and count of each person on a table.
        </li>
        <li>Public tables are visible to anyone who opens them, and invite leagues to anyone who has the link.</li>
      </ul>
      <p>We do not sell, rent or share personal data with anyone else, and we do not use it for advertising.</p>

      <h2>6. How long we keep data</h2>
      <table class="legal-table">
        <thead>
          <tr>
            <th>Data</th>
            <th>Kept for</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>People on tables: name, time zone, count, recorded places and milestone dates</td>
            <td>
              As long as the person is on a table in use. Deleted automatically 30 days after anyone last viewed them; people in an invite
              league stay while the link exists.
            </td>
          </tr>
          <tr>
            <td>Detailed counts over time</td>
            <td>40 days; after that only one earlier count is kept per person, and those around 1 January, from which the year's total is counted</td>
          </tr>
          <tr>
            <td>Invite links</td>
            <td>Until turned off, or 90 days after the link was last opened (the main table has no expiry)</td>
          </tr>
          <tr>
            <td>Daily picks on a table</td>
            <td>30 days</td>
          </tr>
          <tr>
            <td>Contact messages</td>
            <td>90 days</td>
          </tr>
          <tr>
            <td>Rate-limit and visitor hashes</td>
            <td>Up to one day</td>
          </tr>
          <tr>
            <td>Removed people</td>
            <td>Only the Focusmate ID and the date of removal, for as long as needed to keep them off the tables</td>
          </tr>
        </tbody>
      </table>

      <h2>7. Security</h2>
      <p>
        The site is served only over HTTPS. A strict Content Security Policy lets your browser send data only to our own server and to
        Focusmate. Access to stored data is limited to the site owner. Invite codes and sign-in tokens are stored only as hashes. The site's
        source code is public, so these measures can be checked by anyone (<a href="#/verify">Verify</a>).
      </p>

      <h2>8. Your rights</h2>
      <div class="summary">
        <b>Your right to object</b>
        <p>
          We process the data in section 3 on the basis of legitimate interests. You may object to this at any time. If you
          are shown on a table and object, we remove you without asking for reasons: write to us through the <Contact /> and choose “Remove
          me from all tables”.
        </p>
      </div>
      <p>
        You also have the right to access your personal data, to have it corrected or erased, and to restrict its processing. To use any of
        these rights, write to us through the <Contact />. We may ask for information needed to confirm that a request concerns you. We
        answer within one month, which may be extended where the law allows for complex requests.
      </p>
      <p>
        When we remove you, we delete your name, time zone, counts and recorded results, and any invite links you created, and stop showing you on every
        table. Your Focusmate ID is kept on a block list so that you are not added again.
      </p>
      <p>
        You also have the right to lodge a complaint with a data protection supervisory authority, in particular in the country where you live
        or work (in the UK, the Information Commissioner's Office).
      </p>

      <h2>9. Children</h2>
      <p>
        Focus League is not directed at children, and we do not knowingly process data about children.
      </p>

      <h2>10. Changes to this policy</h2>
      <p>
        If we change how we handle data, we will update this page and its date. The full history of this page is public in the site's source
        code.
      </p>

      <p class="hint">
        See also the <a href="#/terms">Terms of Use</a> and <a href="#/verify">how you can verify these claims</a>
        {SOURCE_URL ? (
          <>
            , or read the <a href={SOURCE_URL}>source code</a>
          </>
        ) : null}
        .
      </p>
    </div>
  );
}

export function TermsPage() {
  return (
    <div class="prose legal">
      <div class="label">Terms of Use · last updated {TERMS_UPDATED}</div>
      <h1>Terms of Use</h1>
      <p>These terms govern use of Focus League (the “site”).</p>

      <h2>1. About the site</h2>
      <p>
        Focus League is an independent, free and non-commercial website. It is <b>not affiliated with, endorsed by or operated by Focusmate
        Inc.</b> “Focusmate” is a trademark of Focusmate Inc. and is used here only to identify the service this site works with. Nothing on
        the site is an official Focusmate service or statement.
      </p>

      <h2>2. No account and no payment</h2>
      <p>The site requires no account and is free of charge. There are no prizes, rewards or money involved in any ranking or achievement.</p>

      <h2>3. Your Focusmate API key</h2>
      <ul>
        <li>Adding a key is optional. The key is stored and used only in your browser, and is sent only to Focusmate.</li>
        <li>
          You are responsible for keeping your key and your device secure, and for using your key in line with Focusmate's terms. You can
          remove the key from the site at any time (Settings → Forget this device), and you can revoke it at any time in your Focusmate
          account.
        </li>
      </ul>

      <h2>4. Acceptable use</h2>
      <p>You agree not to:</p>
      <ul>
        <li>attempt to disrupt, overload, attack or gain unauthorised access to the site or its server;</li>
        <li>use automated means to extract data from the site, or use the site to collect information about people;</li>
        <li>use the site to harass, shame or pressure anyone, or create invite leagues that are misleading or abusive;</li>
        <li>use the site for any commercial purpose or in violation of any law or of Focusmate's terms.</li>
      </ul>
      <p>We may limit or block access, and remove invite leagues, to protect the site or its users.</p>

      <h2>5. Information shown on the site</h2>
      <p>
        Counts, rankings, statistics and achievements are calculated automatically from information obtained from Focusmate's API. They may be
        delayed, incomplete or inaccurate, are provided for motivation and entertainment only, and should not be relied on for any other
        purpose.
      </p>

      <h2>6. People shown on the tables</h2>
      <p>
        The tables show a Focusmate display name and session count, as described in the <a href="#/privacy">Privacy Policy</a>. Anyone can ask to be
        removed through the <Contact />, and will be removed from all tables, normally within a few days and at the latest within one month.
      </p>

      <h2>7. Source code</h2>
      <p>
        The site's source code is published under the MIT License
        {SOURCE_URL ? (
          <>
            {' '}
            (<a href={SOURCE_URL}>GitHub</a>)
          </>
        ) : null}
        . That license governs use of the code; these terms govern use of the website.
      </p>

      <h2>8. Availability and changes</h2>
      <p>
        The site is run on a voluntary basis. We may change, suspend or discontinue any part of it at any time, without notice. It may stop
        working if Focusmate changes or limits its API.
      </p>

      <h2>9. No warranty</h2>
      <p>
        The site is provided “as is” and “as available”, without any warranty as to its accuracy, availability or fitness for a particular
        purpose.
      </p>

      <h2>10. Liability</h2>
      <p>
        The site is provided free of charge. We are liable without limitation for damage caused intentionally or by gross negligence, for
        injury to life, body or health, and wherever mandatory law provides for liability. Otherwise, we are not liable for damage arising
        from use of, or inability to use, the site, including loss of data stored in your browser. Your statutory rights as a consumer are not
        affected.
      </p>

      <h2>11. Changes to these terms</h2>
      <p>We may update these terms. The version published here, with its date, applies whenever you use the site.</p>

      <h2>12. Severability</h2>
      <p>If any part of these terms is found invalid or unenforceable, the rest remains in effect.</p>

      <h2>13. Contact</h2>
      <p>
        Questions about these terms: the <Contact />.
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
