-- Contact form: suggestions and "remove me" requests, readable only by the site owner. Deleted after 90 days.
CREATE TABLE messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,            -- 'idea' | 'remove' | 'other'
  body TEXT NOT NULL,
  reply_to TEXT,                 -- optional, typed by the sender
  person_id TEXT,                -- who they picked on the table, if any (for removal requests)
  created_at INTEGER NOT NULL
);

-- People removed from every board at their request.
CREATE TABLE hidden (person_id TEXT PRIMARY KEY, created_at INTEGER NOT NULL);
