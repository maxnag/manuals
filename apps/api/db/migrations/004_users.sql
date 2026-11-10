CREATE TABLE users (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT        NOT NULL,
  first_name    TEXT        NOT NULL,
  last_name     TEXT        NOT NULL,
  password_hash TEXT        NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT users_email_key UNIQUE (email),
  CONSTRAINT users_email_lower_check CHECK (email = lower(email))
);

ALTER TABLE workspaces ADD COLUMN user_id UUID REFERENCES users (id) ON DELETE CASCADE;
ALTER TABLE workspaces ADD CONSTRAINT workspaces_user_id_key UNIQUE (user_id);

COMMENT ON TABLE users IS 'Accounts: email and password sign-in; every user owns exactly one workspace';
COMMENT ON COLUMN users.email IS 'Sign-in name, stored lower-cased so that the unique constraint is case-insensitive';
COMMENT ON COLUMN users.first_name IS 'Shown as entered: names are not normalized or restricted to a script';
COMMENT ON COLUMN users.last_name IS 'Shown as entered: names are not normalized or restricted to a script';
COMMENT ON COLUMN users.password_hash IS 'PHC string of argon2id: algorithm, parameters and salt travel with the hash';
COMMENT ON COLUMN workspaces.user_id IS 'Owner of the workspace; NULL for the workspace of the CLI tools, which acts without a user';
