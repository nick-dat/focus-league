-- Security review fixes: cheap first-snapshot lookups, invite expiry, prunable usage records.
ALTER TABLE people ADD COLUMN first_snap INTEGER;
UPDATE people SET first_snap = (SELECT MIN(ts) FROM snapshots s WHERE s.person_id = people.id);

ALTER TABLE invites ADD COLUMN last_used INTEGER NOT NULL DEFAULT 0;
UPDATE invites SET last_used = updated_at;

-- The owner's miss-watch doesn't need partners' ids.
UPDATE owner_watch SET partner_id = NULL;
