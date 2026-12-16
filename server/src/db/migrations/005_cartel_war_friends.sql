-- Persisted CARTEL WAR friendships (mutual, one row per direction).
-- Friend requests live in cw_friend_requests; accepting one creates both rows.

CREATE TABLE IF NOT EXISTS cw_friends (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  friend_uid uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, friend_uid)
);
CREATE INDEX IF NOT EXISTS cw_friends_friend_idx ON cw_friends (friend_uid);
