import { expect, test } from '@playwright/test';
import { GAME, gameFrame, waitForGameFrame } from './helpers';

test.describe('solo player runtime', () => {
  test('mode gate loads the sandboxed build, zoom works and exit tears it down', async ({ page }) => {
    await page.goto('/play/neon-runner');
    await expect(page.getByText('Choose how you play')).toBeVisible();
    await expect(page.getByRole('button', { name: /Desktop/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Mobile/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Console/ })).toBeVisible();
    await expect(page.locator('iframe')).toHaveCount(0);

    await page.getByRole('button', { name: /Desktop/ }).click();
    const iframe = await waitForGameFrame(page);

    const src = await iframe.getAttribute('src');
    expect(src).toContain('/g/');
    expect((await iframe.getAttribute('sandbox')) ?? '').toContain('allow-scripts');

    const frame = gameFrame(page);
    await expect(frame.locator('canvas')).toBeVisible({ timeout: 20_000 });
    await expect(frame.locator('body')).toContainText(/SPACE \/ TAP TO JUMP|TAP TO JUMP/i);

    const stage = page.locator('.player-frame');
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await expect(stage).toHaveCSS('transform', /matrix\(1\.1, 0, 0, 1\.1, 0, 0\)|scale\(1\.1\)/);
    await page.getByRole('button', { name: 'Reset zoom' }).click();
    await expect(stage).toHaveCSS('transform', /matrix\(1, 0, 0, 1, 0, 0\)|scale\(1\)/);

    await page.getByRole('button', { name: 'Exit' }).click();
    await expect(page).toHaveURL(/\/game\/neon-runner/);
    await expect(page.locator('iframe')).toHaveCount(0);
  });

  test('mobile mode renders a landscape touch pad that types into the isolated build', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto('/play/neon-runner');
    await page.getByRole('button', { name: /Mobile/ }).click();

    const iframe = await waitForGameFrame(page);
    expect(await iframe.getAttribute('sandbox')).toContain('allow-scripts');

    const controls = page.locator('.mobile-controls');
    await expect(controls).toBeVisible();
    await expect(controls.locator('.touch-dpad')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Button JUMP' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Button GO' })).toBeVisible();

    const frame = gameFrame(page);
    await expect(frame.locator('canvas')).toBeVisible({ timeout: 20_000 });
    await frame.locator('body').evaluate(() => {
      (window as unknown as { __keys: string[] }).__keys = [];
      window.addEventListener('keydown', (event) => {
        (window as unknown as { __keys: string[] }).__keys.push(event.code);
      });
    });

    await page.getByRole('button', { name: 'Button JUMP' }).click();
    await expect
      .poll(async () => frame.locator('body').evaluate(() => (window as unknown as { __keys?: string[] }).__keys ?? []))
      .toContain('Space');

    // The touch layer sits over the frame, not instead of it.
    const frameBox = await iframe.boundingBox();
    const padBox = await controls.boundingBox();
    expect(frameBox && padBox && padBox.y < frameBox.y + frameBox.height).toBeTruthy();
    expect(await iframe.getAttribute('src')).toContain(GAME);
  });
});
