-- The cron asks for pending rows every minute: find them without reading the whole table.
CREATE INDEX IF NOT EXISTS owner_watch_pending ON owner_watch(state, first_absent);
