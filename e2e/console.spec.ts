import { expect, test } from '@playwright/test';
import { GAME, gameFrame, waitForGameFrame } from './helpers';

test.describe('console mode with a phone remote', () => {
  test(
    'a phone joins, the game launches, pad input reaches the build and the phone drives the site',
    async ({ browser, page: host }) => {
    await host.goto('/play/neon-runner');
    await host.getByRole('button', { name: /Console/ }).click();

    const code = (await host.locator('.pair-code').textContent({ timeout: 20_000 }))?.trim() ?? '';
    expect(code).toMatch(/^[A-Z0-9]{6}$/);
    await expect(host.getByText(/Waiting for the first controller/i)).toBeVisible();

    const phoneContext = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true });
    const phone = await phoneContext.newPage();

    try {
      await phone.goto(`/remote/${code}`);
      await expect(phone.getByRole('heading', { name: 'Pick a controller name' })).toBeVisible();
      await phone.getByLabel('Your name').fill('Harsh');
      await phone.getByRole('button', { name: 'Connect controller' }).click();

      await expect(phone.locator('.remote-pad')).toBeVisible({ timeout: 20_000 });
      await expect(host.getByText(code, { exact: false }).first()).toBeVisible();

      // Lobby state: host sees the room code, how many controllers are connected,
      // and whether the first phone is present before the match can start.
      await expect(host.locator('.console-hud')).toContainText(code);
      await expect(host.locator('.console-hud-phones')).toContainText('1 phone connected');

      // The first connected phone is the cue to launch on the big screen.
      const iframe = await waitForGameFrame(host);
      expect(await iframe.getAttribute('src')).toContain(GAME);

      // The phone swaps to the controls for this specific title.
      await expect(phone.locator('.remote-game')).toBeVisible({ timeout: 20_000 });
      await expect(phone.locator('.remote-game .eyebrow')).toHaveText('Neon Runner');
      await expect(phone.getByRole('button', { name: 'Button JUMP' })).toBeVisible();
      await expect(phone.getByRole('button', { name: 'Button GO' })).toBeVisible();

      const frame = gameFrame(host);
      await expect(frame.locator('canvas')).toBeVisible({ timeout: 20_000 });
      await frame.locator('body').evaluate(() => {
        (window as unknown as { __keys: string[] }).__keys = [];
        window.addEventListener('keydown', (event) => {
          (window as unknown as { __keys: string[] }).__keys.push(event.code);
        });
      });

      await phone.getByRole('button', { name: 'Button JUMP' }).tap();
      await expect
        .poll(async () => frame.locator('body').evaluate(() => (window as unknown as { __keys?: string[] }).__keys ?? []))
        .toContain('Space');

      // Lobby state: host sees the room code, how many controllers are connected,
      // and whether the first phone is present before the match can start.
      await expect(host.locator('.console-hud')).toContainText(code);
      await expect(host.locator('.console-hud-phones')).toContainText('1 phone connected');

      // The phone can also drive the storefront itself.
      await phone.getByRole('button', { name: 'Home' }).tap();
      await expect(host).toHaveURL(/\/$/, { timeout: 15_000 });
    } finally {
      if ((await host.locator('.console-hud-end').count()) > 0) {
        await host.locator('.console-hud-end').click();
      }
      await phoneContext.close();
    }
  });
});
