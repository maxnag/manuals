ALTER TABLE users ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0;

CREATE TABLE password_reset_tokens (
  token_hash TEXT        PRIMARY KEY,
  user_id    UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX password_reset_tokens_user_id_idx ON password_reset_tokens (user_id);
CREATE INDEX password_reset_tokens_expires_at_idx ON password_reset_tokens (expires_at);

COMMENT ON COLUMN users.session_version IS 'Carried by every session token; raised by a password reset, which signs out every session issued before it';
COMMENT ON TABLE password_reset_tokens IS 'Live password reset links: at most one per user, deleted when used; expired rows are deleted when the next link is issued';
COMMENT ON COLUMN password_reset_tokens.token_hash IS 'Hex sha256 of the token sent by email: the table alone cannot reset a password. A fast hash is enough, the token is 256 random bits';
COMMENT ON COLUMN password_reset_tokens.expires_at IS 'The link stops working at this time';
