-- The site's main table (the owner's league) is public: anyone can find themselves on it without a link.
ALTER TABLE invites ADD COLUMN tz TEXT NOT NULL DEFAULT 'UTC';
ALTER TABLE invites ADD COLUMN week_start INTEGER NOT NULL DEFAULT 1;
ALTER TABLE invites ADD COLUMN is_public INTEGER NOT NULL DEFAULT 0;
UPDATE invites SET is_public = 1, tz = 'Europe/Berlin' WHERE manage_hash = '-';

-- Final standings of shared leagues (public counts only), recorded after each day, week and month ends.
CREATE TABLE results (
  league TEXT NOT NULL,      -- invite code_hash
  period TEXT NOT NULL,      -- 'day' | 'week' | 'month'
  pkey TEXT NOT NULL,        -- '2026-12-13' (day / week start) or '2026-12'
  person_id TEXT NOT NULL,
  place INTEGER NOT NULL,
  value INTEGER NOT NULL,
  field INTEGER NOT NULL,    -- how many people were ranked
  PRIMARY KEY (league, period, pkey, person_id)
);
CREATE INDEX results_person ON results(person_id, league);

-- When someone's public lifetime count crossed a milestone (only known once we track them).
CREATE TABLE milestones (
  person_id TEXT NOT NULL,
  n INTEGER NOT NULL,
  ts INTEGER NOT NULL,
  PRIMARY KEY (person_id, n)
);
