-- Google sign-in alongside email/password accounts.
-- Google-only accounts have no local password, so password_hash becomes nullable.
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;

-- Firebase Authentication UID from the verified Google ID token.
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub text;

CREATE UNIQUE INDEX IF NOT EXISTS users_google_sub_unique ON users (google_sub) WHERE google_sub IS NOT NULL;
