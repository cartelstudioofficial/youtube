-- CARTEL WAR online layer backed by Cartel Play accounts.
-- One profile per Cartel Play user (copy of the game's cloud-synced fields),
-- friend requests, room invitations, live presence and public rooms.

CREATE TABLE IF NOT EXISTS cw_profiles (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  player_id text NOT NULL UNIQUE,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS cw_friend_requests (
  id text PRIMARY KEY,
  from_uid uuid NOT NULL,
  to_uid uuid NOT NULL,
  data jsonb NOT NULL,
  created_at double precision NOT NULL,
  status text NOT NULL DEFAULT 'pending'
);
CREATE INDEX IF NOT EXISTS cw_friend_requests_to_idx ON cw_friend_requests (to_uid, status);

CREATE TABLE IF NOT EXISTS cw_invites (
  id text PRIMARY KEY,
  from_uid uuid NOT NULL,
  to_uid uuid NOT NULL,
  data jsonb NOT NULL,
  expires_at double precision NOT NULL,
  status text NOT NULL DEFAULT 'pending'
);
CREATE INDEX IF NOT EXISTS cw_invites_to_idx ON cw_invites (to_uid, status);

CREATE TABLE IF NOT EXISTS cw_presence (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_seen double precision NOT NULL
);

CREATE TABLE IF NOT EXISTS cw_rooms (
  room_code text PRIMARY KEY,
  host_uid uuid NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_seen double precision NOT NULL
);
