import { expect, test } from '@playwright/test';
import { GAME, WEB } from './helpers';

test.describe('big screen + phone controllers', () => {
  test('two phones join, start the match, send input and see the room close', async ({ browser, page: host }) => {
    await host.goto('/bigscreen/arena-clash');
    await expect(host.getByText('ROOM CODE')).toBeVisible({ timeout: 20_000 });

    const code = (await host.locator('.room-code strong').textContent())?.trim();
    expect(code).toMatch(/^[A-Z0-9]{6}$/);
    const joinUrl = `${WEB}/controller/${code}`;

    const phoneA = await browser.newContext({ viewport: { width: 420, height: 880 } });
    const phoneB = await browser.newContext({ viewport: { width: 420, height: 880 } });
    const pageA = await phoneA.newPage();
    const pageB = await phoneB.newPage();

    try {
      for (const [page, name] of [
        [pageA, 'Harsh'],
        [pageB, 'Riya'],
      ] as const) {
        await page.goto(joinUrl);
        await expect(page.getByRole('heading', { name: 'Pick a player name' })).toBeVisible();
        await page.getByRole('textbox', { name: 'Your name' }).fill(name);
        await page.getByRole('button', { name: 'Join room' }).click();
        await expect(page.getByRole('heading', { name: 'Waiting for the host' })).toBeVisible({ timeout: 20_000 });
      }

      await expect(host.getByText('Harsh', { exact: true })).toBeVisible();
      await expect(host.getByText('Riya', { exact: true })).toBeVisible();
      await expect(host.getByText('2/8')).toBeVisible();

      const start = host.getByRole('button', { name: /Start game/ });
      await expect(start).toBeEnabled();
      await start.click();

      await expect(pageA.getByText('Live', { exact: true })).toBeVisible({ timeout: 20_000 });
      await expect(pageA.locator('.joystick')).toBeVisible();

      // Attach a recorder inside the game frame: it proves controller input crossed
      // the socket, the host page and the postMessage bridge into the game.
      await expect(host.locator(`iframe[src^="${GAME}"]`)).toBeVisible();
      let frame = host.frames().find((entry) => entry.url().startsWith(GAME));
      for (let i = 0; i < 40 && !frame; i += 1) {
        await host.waitForTimeout(250);
        frame = host.frames().find((entry) => entry.url().startsWith(GAME));
      }
      expect(frame).toBeTruthy();
      await frame!.evaluate(() => {
        const scope = window as unknown as { __seen?: Array<{ kind: string; id?: string; x?: number; y?: number; down?: boolean }> };
        scope.__seen = [];
        window.addEventListener('message', (event) => {
          const data = event.data as { type?: string; input?: { kind?: string; id?: string; x?: number; y?: number; down?: boolean } } | null;
          if (data?.type === 'cp:input' && data.input) {
            scope.__seen!.push({ kind: data.input.kind ?? '', id: data.input.id, x: data.input.x, y: data.input.y, down: data.input.down });
          }
        });
      });

      // Real pointer drag on the on-screen stick.
      const stick = await pageA.locator('.joystick').boundingBox();
      expect(stick).not.toBeNull();
      const cx = stick!.x + stick!.width / 2;
      const cy = stick!.y + stick!.height / 2;
      await pageA.mouse.move(cx, cy);
      await pageA.mouse.down();
      await pageA.mouse.move(cx + stick!.width * 0.3, cy - 10, { steps: 12 });
      await pageA.mouse.up();

      await expect
        .poll(
          async () =>
            frame!.evaluate(() => {
              const scope = window as unknown as { __seen?: Array<{ kind: string; x?: number }> };
              return (scope.__seen ?? []).filter((entry) => entry.kind === 'move' && Math.abs(entry.x ?? 0) > 0.4).length;
            }),
          { timeout: 15_000 },
        )
        .toBeGreaterThan(0);

      await pageA.getByRole('button', { name: 'Button A' }).click();
      await expect
        .poll(
          async () =>
            frame!.evaluate(() => {
              const scope = window as unknown as { __seen?: Array<{ kind: string; id?: string; down?: boolean }> };
              return (scope.__seen ?? []).filter((entry) => entry.kind === 'button' && entry.id === 'a' && entry.down === true).length;
            }),
          { timeout: 15_000 },
        )
        .toBeGreaterThan(0);

      await host.getByRole('button', { name: 'End room' }).click();
      await expect(host.getByText('Room closed')).toBeVisible({ timeout: 20_000 });
      await expect(pageA.getByText('The room has ended')).toBeVisible({ timeout: 20_000 });
      await expect(pageB.getByText('The room has ended')).toBeVisible({ timeout: 20_000 });
    } finally {
      await phoneA.close();
      await phoneB.close();
    }
  });
});
