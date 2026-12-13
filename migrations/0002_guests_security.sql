-- Goals are optional; existing users (the owner) keep theirs on.
ALTER TABLE users ADD COLUMN goal_enabled INTEGER NOT NULL DEFAULT 0;
UPDATE users SET goal_enabled = 1;

-- League invite links: hash for lookup, encrypted copy so the owner can see/copy it again.
ALTER TABLE users ADD COLUMN invite_hash TEXT;
ALTER TABLE users ADD COLUMN invite_enc TEXT;
CREATE UNIQUE INDEX users_invite_hash ON users(invite_hash);

-- Guests: which league they joined (user_id = league owner) and who they play as.
ALTER TABLE auth_tokens ADD COLUMN person_id TEXT;

-- Spread person refreshes over minutes without writing a "last checked" row every time.
ALTER TABLE people ADD COLUMN bucket INTEGER NOT NULL DEFAULT 0;
UPDATE people SET bucket = abs(random()) % 60;
CREATE INDEX people_bucket ON people(bucket);
CREATE INDEX follows_person ON follows(person_id);
CREATE INDEX people_name ON people(name COLLATE NOCASE);
