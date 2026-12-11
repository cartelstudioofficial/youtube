-- Console sessions: a big screen (the whole storefront) controlled by one or more phones.
CREATE TABLE console_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  host_token_hash text NOT NULL,
  status text NOT NULL DEFAULT 'LOBBY' CHECK (status IN ('LOBBY', 'ACTIVE', 'ENDED', 'EXPIRED')),
  context jsonb NOT NULL DEFAULT '{}'::jsonb,
  max_phones integer NOT NULL DEFAULT 4 CHECK (max_phones BETWEEN 1 AND 8),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  ended_at timestamptz
);

CREATE INDEX console_sessions_code_idx ON console_sessions (code);
CREATE INDEX console_sessions_expiry_idx ON console_sessions (expires_at);

CREATE TABLE console_phones (
  id uuid PRIMARY KEY,
  console_id uuid NOT NULL REFERENCES console_sessions(id) ON DELETE CASCADE,
  nickname text NOT NULL,
  slot integer NOT NULL,
  joined_at timestamptz NOT NULL DEFAULT now(),
  left_at timestamptz
);

CREATE INDEX console_phones_console_idx ON console_phones (console_id);

-- The platform ships a generic touch bridge and a phone-console bridge, so every
-- published title is playable from a phone even when its build only reads keys.
INSERT INTO game_devices (game_id, device)
SELECT id, 'MOBILE'::device_type FROM games
ON CONFLICT DO NOTHING;

INSERT INTO game_devices (game_id, device)
SELECT id, 'TABLET'::device_type FROM games
ON CONFLICT DO NOTHING;

INSERT INTO game_inputs (game_id, input)
SELECT id, 'TOUCH'::input_method FROM games
ON CONFLICT DO NOTHING;
