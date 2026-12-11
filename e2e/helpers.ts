import fs from 'node:fs';
import path from 'node:path';
import { expect, type APIRequestContext, type Page } from '@playwright/test';

export const WEB = process.env.E2E_WEB_ORIGIN ?? 'http://localhost:5173';
export const API = process.env.E2E_API_ORIGIN ?? 'http://localhost:5174';
export const GAME = process.env.E2E_GAME_ORIGIN ?? 'http://localhost:5175';

function readEnv(name: string): string {
  if (process.env[name]) return process.env[name]!;
  const file = path.resolve(process.cwd(), '.env');
  if (fs.existsSync(file)) {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
      if (match && match[1] === name) return match[2];
    }
  }
  throw new Error(`Missing ${name}; run npm run seed first`);
}

export const CREDENTIALS = {
  admin: {
    email: process.env.SEED_ADMIN_EMAIL ?? readEnv('SEED_ADMIN_EMAIL'),
    password: process.env.SEED_ADMIN_PASSWORD ?? readEnv('SEED_ADMIN_PASSWORD'),
  },
  developer: {
    email: process.env.SEED_DEVELOPER_EMAIL ?? readEnv('SEED_DEVELOPER_EMAIL'),
    password: process.env.SEED_DEVELOPER_PASSWORD ?? readEnv('SEED_DEVELOPER_PASSWORD'),
  },
};

export const ASSETS = {
  package: path.resolve('fixtures/build/neon-runner.zip'),
  cover: path.resolve('fixtures/test-assets/cover.png'),
  banner: path.resolve('fixtures/test-assets/banner.png'),
  badZip: path.resolve('fixtures/test-assets/bad-build.zip'),
  traversalZip: path.resolve('fixtures/test-assets/traversal-build.zip'),
};

export function uniqueName(prefix: string): string {
  return `${prefix} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

export async function login(page: Page, who: 'admin' | 'developer', email?: string, password?: string): Promise<void> {
  const account = CREDENTIALS[who];
  await page.goto('/login');
  await page.getByLabel('Email').fill(email ?? account.email);
  await page.getByLabel('Password').fill(password ?? account.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).not.toHaveURL(/\/login/, { timeout: 20_000 });
}

/** Fills the shared GameUploadForm and submits it. */
export async function fillUploadForm(
  page: Page,
  input: {
    name: string;
    shortDescription?: string;
    description?: string;
    pkg?: string;
    cover?: string;
    banner?: string;
  },
): Promise<void> {
  await page.getByLabel('Game name', { exact: true }).fill(input.name);
  await page
    .getByLabel('Short description', { exact: true })
    .fill(input.shortDescription ?? `${input.name} is a test build submitted by the automated end-to-end suite.`);
  await page
    .getByLabel('Description', { exact: true })
    .fill(
      input.description ??
        `${input.name} is uploaded by the automated end-to-end suite to exercise package validation, the review queue and the publishing pipeline. It is not meant to stay in the catalogue.`,
    );
  const files = page.locator('input[type=file]');
  await files.nth(0).setInputFiles(input.pkg ?? ASSETS.package);
  await files.nth(2).setInputFiles(input.cover ?? ASSETS.cover);
  await files.nth(3).setInputFiles(input.banner ?? ASSETS.banner);
}

export async function submitUploadForm(page: Page, label: string | RegExp): Promise<void> {
  await page.getByRole('button', { name: label }).click();
}

/** CSRF token mirror of the readable cookie, used with same-origin request calls. */
export async function csrfToken(page: Page): Promise<string> {
  const cookies = await page.context().cookies(WEB);
  const cookie = cookies.find((entry) => entry.name === 'cp_csrf');
  if (!cookie) throw new Error('cp_csrf cookie not found; sign in first');
  return cookie.value;
}

export async function apiGet(request: APIRequestContext, route: string) {
  return request.get(route, { headers: { origin: WEB } });
}

/** Absolute iframe frame that points at the isolated game origin. */
export function gameFrame(page: Page) {
  return page.frameLocator(`iframe[src^="${GAME}"]`);
}

export async function waitForGameFrame(page: Page) {
  const frame = page.locator(`iframe[src^="${GAME}"]`);
  await expect(frame).toBeVisible({ timeout: 20_000 });
  return frame;
}
