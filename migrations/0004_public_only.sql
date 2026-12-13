-- v3: the server keeps only PUBLIC Focusmate data.
-- No API keys, no sessions, no accounts, no "who follows whom". Keys and sessions live only in each user's browser.

CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);

-- Opt-in invite links: the only stored link between a person and a list of people. Removed when turned off.
CREATE TABLE invites (
  code_hash TEXT PRIMARY KEY,          -- sha256(code); the code itself is never stored
  manage_hash TEXT NOT NULL,           -- sha256(manage token kept on the creator's device); '-' = managed by the site owner
  owner_id TEXT NOT NULL,              -- public Focusmate id of the creator
  owner_name TEXT NOT NULL,            -- public display name
  ids TEXT NOT NULL,                   -- JSON array of public Focusmate ids in the league
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX invites_manage ON invites(manage_hash);
CREATE INDEX invites_owner ON invites(owner_id);

-- Keep the site owner's existing invite link working (same code, same league).
INSERT INTO invites (code_hash, manage_hash, owner_id, owner_name, ids, created_at, updated_at)
SELECT u.invite_hash, '-', u.id, u.name,
       (SELECT json_group_array(id) FROM (SELECT f.person_id AS id FROM follows f WHERE f.owner_id = u.id
                                          UNION SELECT u.id)),
       unixepoch() * 1000, unixepoch() * 1000
FROM users u WHERE u.invite_hash IS NOT NULL;

-- People: public name + public lifetime count, refreshed by the cron.
ALTER TABLE people ADD COLUMN last_requested INTEGER NOT NULL DEFAULT 0;  -- last time a board asked for them
ALTER TABLE people ADD COLUMN changed_at INTEGER NOT NULL DEFAULT 0;      -- when their count last went up (tie-break)
ALTER TABLE people ADD COLUMN status TEXT NOT NULL DEFAULT 'ok';          -- 'new' (queued) | 'ok' | 'missing' (404)
UPDATE people SET changed_at = COALESCE((SELECT MAX(ts) FROM snapshots s WHERE s.person_id = people.id), 0),
                  last_requested = unixepoch() * 1000;
CREATE INDEX people_requested ON people(last_requested);
CREATE INDEX people_status ON people(status);

-- Site-owner sign-in (one-time link -> cookie). Hashed tokens only.
CREATE TABLE owner_tokens (
  token_hash TEXT PRIMARY KEY,
  kind TEXT NOT NULL,                  -- 'link' | 'session'
  expires_at INTEGER NOT NULL
);

-- Site owner's own sessions that vanished from Focusmate's API (the owner's key, the owner's data).
CREATE TABLE owner_watch (
  session_id TEXT PRIMARY KEY,
  start_ms INTEGER NOT NULL,
  duration_min INTEGER NOT NULL,
  requested_ms INTEGER,
  partner_id TEXT,
  last_seen INTEGER NOT NULL,          -- last fetch that still listed it
  first_absent INTEGER NOT NULL,       -- first fetch that no longer listed it
  state TEXT NOT NULL                  -- 'pending' | 'missed' | 'cancelled' | 'unsure'
);

-- Anonymous usage counts. Daily uniques use a salt that is replaced every day, and the per-day hashes are deleted.
CREATE TABLE usage_daily (day TEXT NOT NULL, metric TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, metric));
CREATE TABLE usage_seen (day TEXT NOT NULL, metric TEXT NOT NULL, h TEXT NOT NULL, PRIMARY KEY (day, metric, h));
CREATE TABLE guest_picks (day TEXT NOT NULL, person_id TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, person_id));

-- Abuse guard: how many new people one client added per hour.
CREATE TABLE admit_log (k TEXT PRIMARY KEY, n INTEGER NOT NULL);

-- Everything private from v2 is deleted.
DROP TABLE IF EXISTS sessions;
DROP TABLE IF EXISTS follows;
DROP TABLE IF EXISTS auth_tokens;
DROP TABLE IF EXISTS users;
