-- CARTEL PLAY initial schema
CREATE TYPE user_status AS ENUM ('ACTIVE', 'SUSPENDED');
CREATE TYPE developer_status AS ENUM ('ACTIVE', 'SUSPENDED');
CREATE TYPE game_status AS ENUM ('PUBLISHED', 'UNPUBLISHED');
CREATE TYPE submission_status AS ENUM ('DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED');
CREATE TYPE room_status AS ENUM ('LOBBY', 'STARTED', 'ENDED', 'EXPIRED');
CREATE TYPE device_type AS ENUM ('DESKTOP', 'TABLET', 'MOBILE');
CREATE TYPE input_method AS ENUM ('KEYBOARD', 'MOUSE', 'TOUCH', 'GAME_CONTROLLER');
CREATE TYPE play_mode AS ENUM ('SOLO', 'LOCAL_MULTIPLAYER', 'BIG_SCREEN');
CREATE TYPE report_status AS ENUM ('OPEN', 'RESOLVED', 'DISMISSED');
CREATE TYPE notification_type AS ENUM ('SUBMISSION_APPROVED', 'SUBMISSION_REJECTED', 'SUBMISSION_RECEIVED', 'GAME_REPORT', 'SYSTEM');

CREATE TABLE roles (
  key text PRIMARY KEY,
  label text NOT NULL
);

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  password_hash text NOT NULL,
  display_name text NOT NULL,
  status user_status NOT NULL DEFAULT 'ACTIVE',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_unique ON users (lower(email));

CREATE TABLE user_roles (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id text NOT NULL REFERENCES roles(key) ON DELETE CASCADE,
  granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role_id)
);

CREATE TABLE developers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  studio_name text NOT NULL,
  website text,
  bio text,
  status developer_status NOT NULL DEFAULT 'ACTIVE',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE categories (
  id serial PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0
);

CREATE TABLE games (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  short_description text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  category_id integer NOT NULL REFERENCES categories(id),
  developer_id uuid REFERENCES developers(id) ON DELETE SET NULL,
  studio_label text NOT NULL DEFAULT 'Cartel Studio',
  cover_key text NOT NULL,
  banner_key text NOT NULL,
  icon_key text,
  player_min integer NOT NULL DEFAULT 1 CHECK (player_min >= 1),
  player_max integer NOT NULL DEFAULT 1 CHECK (player_max >= player_min),
  aspect_ratio text NOT NULL DEFAULT '16 / 9',
  status game_status NOT NULL DEFAULT 'UNPUBLISHED',
  featured boolean NOT NULL DEFAULT false,
  plays_count integer NOT NULL DEFAULT 0,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX games_category_idx ON games (category_id);
CREATE INDEX games_status_published_idx ON games (status, published_at DESC);
CREATE INDEX games_featured_idx ON games (featured) WHERE featured;
CREATE INDEX games_plays_idx ON games (plays_count DESC);

CREATE TABLE game_devices (
  game_id uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  device device_type NOT NULL,
  PRIMARY KEY (game_id, device)
);

CREATE TABLE game_inputs (
  game_id uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  input input_method NOT NULL,
  PRIMARY KEY (game_id, input)
);

CREATE TABLE game_play_modes (
  game_id uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  mode play_mode NOT NULL,
  PRIMARY KEY (game_id, mode)
);

CREATE TABLE game_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  version_no integer NOT NULL,
  storage_key text NOT NULL,
  entry_file text NOT NULL,
  package_bytes bigint NOT NULL,
  checksum text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (game_id, version_no)
);
CREATE INDEX game_versions_game_idx ON game_versions (game_id, version_no DESC);

CREATE TABLE game_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  version_id uuid REFERENCES game_versions(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('cover', 'banner', 'icon', 'screenshot')),
  storage_key text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX game_assets_game_idx ON game_assets (game_id, kind, sort_order);

CREATE TABLE controller_configs (
  game_id uuid PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,
  config jsonb NOT NULL,
  custom_controller_key text,
  custom_controller_entry text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE game_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text NOT NULL UNIQUE,
  developer_id uuid NOT NULL REFERENCES developers(id) ON DELETE CASCADE,
  parent_submission_id uuid REFERENCES game_submissions(id) ON DELETE SET NULL,
  game_id uuid REFERENCES games(id) ON DELETE SET NULL,
  name text NOT NULL,
  slug text NOT NULL,
  short_description text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  category_id integer NOT NULL REFERENCES categories(id),
  player_min integer NOT NULL DEFAULT 1,
  player_max integer NOT NULL DEFAULT 1,
  devices text[] NOT NULL DEFAULT '{}',
  inputs text[] NOT NULL DEFAULT '{}',
  play_modes text[] NOT NULL DEFAULT '{}',
  cover_key text NOT NULL,
  banner_key text NOT NULL,
  screenshots jsonb NOT NULL DEFAULT '[]'::jsonb,
  aspect_ratio text NOT NULL DEFAULT '16 / 9',
  controller_config jsonb,
  controller_custom boolean NOT NULL DEFAULT false,
  custom_controller_key text,
  custom_controller_entry text,
  package_key text NOT NULL,
  package_entry text NOT NULL,
  package_bytes bigint NOT NULL,
  package_checksum text NOT NULL,
  source_key text,
  status submission_status NOT NULL DEFAULT 'DRAFT',
  rejection_reason text,
  validation jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX submissions_developer_idx ON game_submissions (developer_id, created_at DESC);
CREATE INDEX submissions_status_idx ON game_submissions (status, submitted_at DESC);
CREATE INDEX submissions_public_idx ON game_submissions (public_id);

CREATE TABLE game_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL REFERENCES game_submissions(id) ON DELETE CASCADE,
  admin_id uuid REFERENCES users(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN ('APPROVED', 'REJECTED', 'RESUBMITTED')),
  reason text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX game_reviews_submission_idx ON game_reviews (submission_id, created_at);

CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type notification_type NOT NULL,
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);

CREATE TABLE game_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  reporter_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  reporter_email text,
  reason text NOT NULL,
  details text NOT NULL DEFAULT '',
  status report_status NOT NULL DEFAULT 'OPEN',
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX game_reports_status_idx ON game_reports (status, created_at DESC);

CREATE TABLE play_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  mode play_mode NOT NULL DEFAULT 'SOLO',
  room_id uuid,
  started_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz
);
CREATE INDEX play_sessions_game_idx ON play_sessions (game_id, started_at DESC);

CREATE TABLE session_players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  play_session_id uuid NOT NULL REFERENCES play_sessions(id) ON DELETE CASCADE,
  player_name text NOT NULL,
  player_slot integer NOT NULL,
  controller_type text NOT NULL DEFAULT 'standard',
  joined_at timestamptz NOT NULL DEFAULT now(),
  left_at timestamptz
);

CREATE TABLE rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  game_id uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  play_session_id uuid REFERENCES play_sessions(id) ON DELETE SET NULL,
  host_token_hash text NOT NULL,
  status room_status NOT NULL DEFAULT 'LOBBY',
  max_players integer NOT NULL DEFAULT 4,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  started_at timestamptz,
  ended_at timestamptz
);
CREATE INDEX rooms_expiry_idx ON rooms (status, expires_at);

CREATE TABLE auth_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf_token text NOT NULL,
  ip text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX auth_sessions_user_idx ON auth_sessions (user_id);
CREATE INDEX auth_sessions_expiry_idx ON auth_sessions (expires_at);

CREATE TABLE platform_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL
);

INSERT INTO roles (key, label) VALUES
  ('USER', 'Player'),
  ('DEVELOPER', 'Developer'),
  ('ADMIN', 'Administrator'),
  ('SUPER_ADMIN', 'Super Administrator');

INSERT INTO categories (slug, name, description, sort_order) VALUES
  ('action', 'Action', 'Fast-paced reflex and combat games', 10),
  ('puzzle', 'Puzzle', 'Think, plan and solve', 20),
  ('arcade', 'Arcade', 'Pick-up-and-play classics', 30);

INSERT INTO platform_settings (key, value) VALUES
  ('submissions_enabled', 'true'::jsonb),
  ('allow_resubmission', 'true'::jsonb),
  ('max_upload_mb', '80'::jsonb),
  ('room_ttl_minutes', '120'::jsonb),
  ('catalogue_sections', '{"featured":true,"trending":true,"newReleases":true}'::jsonb);
