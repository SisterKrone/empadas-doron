export const usersMigration: string = `
  CREATE TABLE users (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username text NOT NULL CHECK (username COLLATE "C" ~ '^[a-z0-9._-]{3,64}$'),
    role text NOT NULL CHECK (role IN ('manager', 'employee')),
    active boolean NOT NULL DEFAULT true,
    password_hash text NOT NULL,
    must_change_password boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT users_username_unique UNIQUE (username)
  );

  CREATE TABLE auth_sessions (
    token_hash text PRIMARY KEY,
    user_id integer NOT NULL REFERENCES users(id),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    expires_at timestamptz NOT NULL
  );

  CREATE INDEX auth_sessions_user_id_idx ON auth_sessions (user_id);

  ALTER TABLE orders
    ADD COLUMN registered_by integer REFERENCES users(id),
    ADD COLUMN confirmed_by integer REFERENCES users(id);

  ALTER TABLE stock_movements
    ADD COLUMN performed_by integer REFERENCES users(id);
`;
