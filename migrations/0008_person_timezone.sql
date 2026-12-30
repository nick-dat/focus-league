-- Each person's time zone, as Focusmate's API gives it with their name and count. Days, weeks and months on the
-- tables start at each person's own midnight. Used only on the server; never sent to browsers.
ALTER TABLE people ADD COLUMN tz TEXT;
