import { expect, test } from '@playwright/test';

test.describe('storefront', () => {
  test('home renders the live catalogue without console errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });

    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Trending this week' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Neon Runner/ }).first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'New releases' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Arcade' })).toBeVisible();

    // Cover artwork is served from the isolated content origin and must actually decode.
    const broken = await page.evaluate(() =>
      Array.from(document.images)
        .filter((image) => image.complete && image.naturalWidth === 0)
        .map((image) => image.currentSrc),
    );
    expect(broken).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('browse search and category filters narrow the catalogue', async ({ page }) => {
    await page.goto('/games');
    await expect(page.getByRole('heading', { name: 'Find your next game' })).toBeVisible();

    const search = page.locator('.filter-bar').getByLabel('Search games');
    await search.fill('Neon Runner');
    await expect(page.getByRole('link', { name: /Neon Runner/ }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: /Blockfall/ })).toHaveCount(0, { timeout: 20_000 });

    await page.goto('/games?category=action');
    await expect(page.getByRole('link', { name: /Neon Runner/ }).first()).toBeVisible();
    const cards = page.locator('a.game-card');
    expect(await cards.count()).toBeGreaterThanOrEqual(3);
    const metas = await cards.allInnerTexts();
    for (const text of metas) expect(text).toContain('Action');
  });

  test('game detail shows modes and the deferred start gate', async ({ page }) => {
    await page.goto('/game/neon-runner');
    await expect(page.getByRole('heading', { name: 'Neon Runner' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Play now' })).toBeVisible();
    await expect(page.getByText('About this game', { exact: false })).toBeVisible();
    await expect(page.getByText('Solo', { exact: false }).first()).toBeVisible();
    // No game executable is requested until the player presses play.
    await expect(page.locator('iframe')).toHaveCount(0);
  });
});
