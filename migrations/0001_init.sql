-- Registered users (people who connected their own Focusmate API key)
CREATE TABLE users (
  id TEXT PRIMARY KEY,                 -- Focusmate userId
  name TEXT NOT NULL,
  email TEXT,
  photo_url TEXT,
  tz TEXT NOT NULL DEFAULT 'UTC',
  member_since TEXT,
  enc_key TEXT NOT NULL,               -- AES-GCM encrypted API key
  total_count INTEGER NOT NULL DEFAULT 0,
  goal_target INTEGER NOT NULL DEFAULT 3000,
  goal_date TEXT NOT NULL DEFAULT '2027-12-31',
  daily_sessions INTEGER NOT NULL DEFAULT 4,
  daily_minutes INTEGER NOT NULL DEFAULT 100,
  week_start INTEGER NOT NULL DEFAULT 1, -- 0=Sunday, 1=Monday
  is_public INTEGER NOT NULL DEFAULT 1,  -- appear on the global board
  import_cursor TEXT,                  -- ISO; history imported back to here (null = not started)
  import_done INTEGER NOT NULL DEFAULT 0,
  rescan_cursor TEXT,                  -- rotating re-scan window for favorite changes
  last_recent_sync INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at INTEGER NOT NULL
);

-- Sessions of registered users
CREATE TABLE sessions (
  user_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  start_ms INTEGER NOT NULL,
  duration_min INTEGER NOT NULL,
  session_type TEXT,
  title TEXT,
  requested_ms INTEGER,
  joined_ms INTEGER,
  completed INTEGER NOT NULL,
  partner_id TEXT,
  PRIMARY KEY (user_id, session_id)
);
CREATE INDEX sessions_user_start ON sessions(user_id, start_ms);

-- Anyone who appears on a leaderboard (favorites + registered users)
CREATE TABLE people (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  total INTEGER,
  checked_at INTEGER NOT NULL DEFAULT 0,
  first_seen INTEGER NOT NULL
);

-- Lifetime-total snapshots, used to derive week/month counts for people we have no sessions for
CREATE TABLE snapshots (
  person_id TEXT NOT NULL,
  ts INTEGER NOT NULL,
  total INTEGER NOT NULL,
  PRIMARY KEY (person_id, ts)
);

-- owner (registered user) follows person (a favorite, or themselves)
CREATE TABLE follows (
  owner_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  checked_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (owner_id, person_id)
);
CREATE INDEX follows_checked ON follows(checked_at);

-- Login cookies (hashed) and one-time login links (hashed)
CREATE TABLE auth_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,                  -- 'session' | 'magic'
  expires_at INTEGER NOT NULL
);
CREATE INDEX auth_user ON auth_tokens(user_id);
