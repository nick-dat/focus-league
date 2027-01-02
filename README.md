# Focus League

A live league table for Focusmate: race your favorites (today, this week, this month, all time). It also shows
streaks, a heatmap, missed sessions and an optional goal.

Live: https://focus-league.focus-league.workers.dev

## Privacy by design
- **Your Focusmate key never reaches our server.** The browser stores it in IndexedDB, encrypted with a
  non-extractable AES-256-GCM key (`web/src/vault.ts`). The browser sends it only to `api.focusmate.com`
  (`web/src/fm.ts`). The CSP `connect-src` allows only `'self'` and `https://api.focusmate.com`.
- **Your sessions and task titles stay on your device.** The browser fetches them from Focusmate and computes
  every statistic locally (`web/src/data.ts`, `web/src/stats.ts`).
- **The server keeps only public data:** names, time zones and lifetime counts (`GET /v1/users/:id`), plus snapshots of those
  counts. It does not record who asked for a board.
  - Invite links are opt-in. They store the league's id list and a first name.
  - Usage is counted anonymously, with a salt that changes every day.
- **The owner exception:** the site owner's own key is the `FM_SERVICE_KEY` Worker secret. It is used for public
  lookups and to watch the owner's own sessions for misses.

## How it works
- **Cloudflare Worker** (`worker/src`) + **D1** + a cron that runs **every minute**, all on the free plan.
- **The table never depends on the database** (`worker/src/table.ts`):
  - The cron keeps one ready-made copy of the public counts in Workers KV. Opening a table reads only that copy, so the
    number of visitors doesn't use up D1's daily allowance (5 million rows on the free plan).
  - If D1 is down or over its allowance, the cron works from the copy: it keeps checking Focusmate, updates the copy, and
    writes what it saw to D1, with the real times, once D1 is back.
  - If the server itself can't be reached, the page shows the last table it saw and keeps trying.
  - `/api/health` answers 200 while the table is at most 15 minutes old, otherwise 503.
  - Never join people to a list of time zones in SQL: that compares everyone with every zone (it took the site down once).
- **Leaderboard:**
  - Everyone is counted the same way: the difference between snapshots of their public lifetime count.
  - Days, weeks and months start at each person's own midnight, using the time zone Focusmate gives for them. Final
    standings are recorded once the period has ended in every member's time zone.
  - Counts rise when a session ends, and sessions end on 5-minute marks. So everyone on the main table, and
    people on recently viewed boards, are re-checked right after each 5-minute mark, at up to 45 lookups a minute.
    People on other boards nobody is viewing are checked about once an hour.
- **Ranks are unique.** Ties are broken in this order:
  1. Who got there first.
  2. Who has more in the longer period.
  3. A daily coin flip.
  - People with 0 in the period aren't ranked.
- **Missed sessions** (`shared/missed.ts`): Focusmate's API leaves out a cancelled session you never joined, so a
  no-show that Focusmate cancels simply vanishes. A session that vanishes is classified by when it disappeared:
  - still listed at its start, gone afterwards: **missed**
  - gone before its start: **cancelled** (not a miss)
  - vanished while nothing was watching: **unsure** (the user answers once)

  The browser watches while the site is open; the server watches the owner's account every minute.
- **Guests** open an invite link (`/#/join/<code>`) and pick themselves; no key is needed.

## Test it like a newcomer
Open a private window, go to the site and paste your key. You see exactly what anyone else sees, because
nothing is account-specific on the server. To see the guest view, open your invite link in a private window.

## Updating safely (nothing is ever lost)
- `npm run deploy` does four things in order:
  1. saves a full copy of the production database to `backups/`;
  2. builds the site, and refuses to continue if it is a test build;
  3. applies new database migrations;
  4. publishes.
- Deploys replace only the code. The database (D1) is separate and keeps all data across deploys. Cloudflare also keeps
  7 days of point-in-time restore (`wrangler d1 time-travel`).
- Migrations only ever **add** tables or columns. Never drop or rename something the live site still reads.
- People's keys, sessions and settings live in their own browsers, so deploys can't touch them.
- To restore from a backup: `npx wrangler d1 execute focus_league --remote --file backups/<file>.sql`.

## Commands
```
npm run build                 # build the web app into dist/
npm run deploy                # build + deploy the Worker
npm run db:remote             # apply migrations to the production DB
node scripts/owner-link.mjs --remote https://focus-league.focus-league.workers.dev [inviteCode]
                              # one-time owner sign-in link (usage stats, owner invite)
```
Secret: `FM_SERVICE_KEY` (the owner's Focusmate key) via `wrangler secret put FM_SERVICE_KEY`; locally in `.dev.vars`.

Local testing without a real key: `node scripts/mock-focusmate.mjs 8788 <madeUpKey> <idsFile>`, then build with
`VITE_FM_BASE=http://localhost:8788/v1` and add that origin to `connect-src` in `dist/_headers`.

## Verifying the live site runs this code
Vite names every built file after a hash of its contents. Run `npm ci && npm run build` on the published commit,
and the names in `dist/assets` match the ones the live site loads (listed on its `/#/verify` page).
