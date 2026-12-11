import { expect, test, request as playwrightRequest } from '@playwright/test';
import fs from 'node:fs';
import { API, ASSETS, CREDENTIALS, GAME, WEB, uniqueName } from './helpers';

async function loginRequest(email: string, password: string) {
  const context = await playwrightRequest.newContext({ baseURL: API, extraHTTPHeaders: { origin: WEB } });
  const response = await context.post('/api/auth/login', { data: { email, password } });
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { csrfToken: string };
  return { context, csrf: body.csrfToken };
}

test.describe('security boundaries', () => {
  test('unauthenticated preview access and path traversal are refused', async () => {
    const context = await playwrightRequest.newContext();
    const preview = await context.get(`${GAME}/preview/00000000-0000-0000-0000-000000000000/index.html`);
    expect(preview.status()).toBe(403);

    const detail = await context.get(`${API}/api/games/neon-runner`);
    const { game } = (await detail.json()) as { game: { id: string } };
    const traversal = await context.get(`${GAME}/g/${game.id}/1/../../package.json`);
    expect(traversal.status()).toBe(404);
    await context.dispose();
  });

  test('player sessions cannot reach admin APIs', async () => {
    const context = await playwrightRequest.newContext({ baseURL: API, extraHTTPHeaders: { origin: WEB } });
    const email = `${uniqueName('player').replace(/\s+/g, '.')}@example.test`;
    const registered = await context.post('/api/auth/register', {
      data: { displayName: 'E2E Player', email, password: 'E2ePlayer!secure123' },
    });
    expect(registered.status()).toBe(201);
    const body = (await registered.json()) as { csrfToken: string };

    const admin = await context.get('/api/admin/games');
    expect(admin.status()).toBe(403);

    const escalation = await context.patch(`/api/admin/games/anything`, {
      data: { featured: true },
      headers: { 'x-csrf-token': body.csrfToken },
    });
    expect(escalation.status()).toBe(403);
    await context.dispose();
  });

  test('authenticated writes require the CSRF header', async () => {
    const { context } = await loginRequest(CREDENTIALS.admin.email, CREDENTIALS.admin.password);
    const missing = await context.post('/api/admin/settings', { data: { maxUploadMb: 60 } });
    expect(missing.status()).toBe(403);
    expect(((await missing.json()) as { code?: string }).code).toBe('csrf_failed');
    await context.dispose();
  });

  test('artifact uploads reject traversal and executable entries server-side', async () => {
    const { context, csrf } = await loginRequest(CREDENTIALS.developer.email, CREDENTIALS.developer.password);
    for (const zip of [ASSETS.traversalZip, ASSETS.badZip]) {
      const response = await context.post('/api/developer/submissions', {
        headers: { 'x-csrf-token': csrf },
        multipart: {
          name: uniqueName('E2E Malicious'),
          shortDescription: 'Server-side rejection probe for the end-to-end security suite.',
          description:
            'This build must never enter the review queue because its archive is unsafe. The API validates paths, extensions, size and entry points before persisting anything.',
          categorySlug: 'action',
          playerMin: '1',
          playerMax: '1',
          devices: 'DESKTOP',
          inputs: 'KEYBOARD',
          playModes: 'SOLO',
          aspectRatio: '16 / 9',
          entryFile: 'index.html',
          package: { name: 'package.zip', mimeType: 'application/zip', buffer: fs.readFileSync(zip) },
          cover: { name: 'cover.png', mimeType: 'image/png', buffer: fs.readFileSync(ASSETS.cover) },
          banner: { name: 'banner.png', mimeType: 'image/png', buffer: fs.readFileSync(ASSETS.banner) },
        },
      });
      expect([400, 422]).toContain(response.status());
      const body = (await response.json()) as { error?: string; details?: unknown };
      expect(JSON.stringify(body).toLowerCase()).toMatch(/path|traversal|file type|entry|not allowed/);
    }
    await context.dispose();
  });

  test('published builds are origin-isolated and unpublished builds are blocked', async () => {
    const context = await playwrightRequest.newContext();
    const detail = await context.get(`${API}/api/games/neon-runner`);
    const { game } = (await detail.json()) as { game: { id: string } };
    const build = await context.get(`${GAME}/g/${game.id}/1/index.html`);
    expect(build.status()).toBe(200);
    const csp = build.headers()['content-security-policy'] ?? '';
    expect(csp).toContain(`frame-ancestors ${WEB}`);
    expect(build.headers()['x-content-type-options']).toBe('nosniff');
    expect(build.headers()['referrer-policy']).toBe('no-referrer');

    // A random, unpublished game id must not expose storage.
    const missing = await context.get(`${GAME}/g/00000000-0000-0000-0000-000000000000/1/index.html`);
    expect(missing.status()).toBe(404);
    await context.dispose();
  });
});
