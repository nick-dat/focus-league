-- We never use the account email; stop keeping it.
UPDATE users SET email = NULL;
