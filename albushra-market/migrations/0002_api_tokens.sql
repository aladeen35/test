-- Publisher API tokens for automated publishing (CI). A token can only create
-- drafts, upload files and submit for review; never touch money or identity.
CREATE TABLE api_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  prefix TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_used_at INTEGER,
  last_ip TEXT,
  revoked_at INTEGER
);
CREATE INDEX api_tokens_user ON api_tokens(user_id);
