import dotenv from 'dotenv';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

// The server is started from the server workspace, while the environment file lives
// at the repository root. Resolve it relative to this module so both `npm run dev`
// (src/config.ts) and the compiled server (dist/config.js) find the same file.
const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.resolve(serverDir, '..');
dotenv.config({ path: path.join(root, '.env') });
dotenv.config();

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) throw new Error(`Missing required environment variable ${name}`);
  return value;
}

const nodeEnv = process.env.NODE_ENV ?? 'development';
const isProduction = nodeEnv === 'production';

export const config = {
  nodeEnv,
  isProduction,
  port: Number(process.env.API_PORT ?? process.env.PORT ?? 5174),
  gamePort: Number(process.env.GAME_PORT ?? 5175),
  publicOrigin: process.env.PUBLIC_ORIGIN ?? 'http://localhost:5173',
  gameOrigin: process.env.GAME_ORIGIN ?? 'http://localhost:5175',
  databaseUrl: process.env.DATABASE_URL,
  databaseDir: path.resolve(root, process.env.DATABASE_DIR ?? '.data/pg'),
  storageDir: path.resolve(root, process.env.STORAGE_DIR ?? 'storage'),
  sessionSecret: required('SESSION_SECRET'),
  previewSecret: required('PREVIEW_SECRET'),
  firebaseProjectId: process.env.FIREBASE_PROJECT_ID ?? 'cartel-play',
  seedAdminEmail: process.env.SEED_ADMIN_EMAIL ?? '',
  seedAdminPassword: process.env.SEED_ADMIN_PASSWORD ?? '',
  seedDeveloperEmail: process.env.SEED_DEVELOPER_EMAIL ?? '',
  seedDeveloperPassword: process.env.SEED_DEVELOPER_PASSWORD ?? '',
  sessionCookie: 'cp_session',
  csrfCookie: 'cp_csrf',
  sessionTtlMs: 1000 * 60 * 60 * 24 * 14,
  roomTtlMs: 1000 * 60 * 60 * 2,
  uploads: {
    maxPackageBytes: 80 * 1024 * 1024,
    maxTotalUploadBytes: 120 * 1024 * 1024,
    maxFiles: 10,
    maxImageBytes: 6 * 1024 * 1024,
    maxEntries: 4000,
    maxExtractedBytes: 300 * 1024 * 1024,
    maxEntryBytes: 80 * 1024 * 1024,
    maxCompressionRatio: 220,
  },
};

export function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}
