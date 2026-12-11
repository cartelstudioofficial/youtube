import { expect, test } from '@playwright/test';
import { API, ASSETS, WEB, apiGet, fillUploadForm, login, submitUploadForm, uniqueName } from './helpers';

test.describe('developer submissions and admin moderation', () => {
  test('invalid builds are blocked, valid builds are queued, approved live and unpublished', async ({ browser, page: dev }) => {
    await login(dev, 'developer');
    await dev.goto('/developer/new');

    // 1. An executable with no entry point never reaches the queue.
    await fillUploadForm(dev, { name: uniqueName('E2E Invalid'), pkg: ASSETS.badZip });
    await submitUploadForm(dev, 'Submit for review');
    await expect(dev.locator('.form-error')).toContainText('File type not allowed');
    await expect(dev.locator('.form-error')).toContainText('index.html');

    // 2. The same form with the real fixture build succeeds and lands in review.
    const name = uniqueName('E2E Publish');
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    await fillUploadForm(dev, { name });
    await submitUploadForm(dev, 'Submit for review');
    await expect(dev).toHaveURL(/\/developer\/submissions\/[0-9a-f-]+/, { timeout: 30_000 });
    await expect(dev.getByText(/pending/i).first()).toBeVisible();
    const submissionUrl = dev.url();
    // 3. An admin sees it in the queue and approves it.
    const adminContext = await browser.newContext();
    const admin = await adminContext.newPage();
    try {
      await login(admin, 'admin');
      await admin.goto('/admin/submissions');
      await admin.getByRole('link', { name: new RegExp(name) }).first().click();
      await expect(admin.getByText(/pending/i).first()).toBeVisible();
      await admin.getByRole('button', { name: 'Approve and publish' }).click();
      await expect(admin.getByText(/approved/i).first()).toBeVisible({ timeout: 20_000 });

      // The public API and storefront now serve the new slug.
      const detail = await apiGet(admin.request, `${API}/api/games/${slug}`);
      expect(detail.status()).toBe(200);
      const payload = (await detail.json()) as { game: { name: string } };
      expect(payload.game.name).toBe(name);

      await admin.getByRole('link', { name: 'Games', exact: true }).click();
      const row = admin.locator('tr', { hasText: slug });
      await expect(row).toBeVisible();
      await expect(row.getByText(/published/i).first()).toBeVisible();
      await row.getByRole('button', { name: 'Unpublish' }).click();
      await expect(row.getByText(/unpublished/i).first()).toBeVisible({ timeout: 20_000 });

      // Removal is immediate at the API level too.
      const gone = await apiGet(admin.request, `${API}/api/games/${slug}`);
      expect(gone.status()).toBe(404);
    } finally {
      await adminContext.close();
    }

    // 4. The developer now sees the same record marked as approved.
    await dev.goto(submissionUrl);
    await expect(dev.getByText(/approved/i).first()).toBeVisible();
  });

  test('rejecting a build shows the reason and allows a linked resubmission', async ({ browser, page: dev }) => {
    await login(dev, 'developer');
    await dev.goto('/developer/new');
    const name = uniqueName('E2E Reject');
    await fillUploadForm(dev, { name });
    await submitUploadForm(dev, 'Submit for review');
    await expect(dev).toHaveURL(/\/developer\/submissions\/[0-9a-f-]+/, { timeout: 30_000 });
    const firstUrl = dev.url();

    const adminContext = await browser.newContext();
    const admin = await adminContext.newPage();
    try {
      await login(admin, 'admin');
      await admin.goto('/admin/submissions');
      await admin.getByRole('link', { name: new RegExp(name) }).first().click();
      await admin.getByRole('button', { name: 'Reject with reason' }).click();
      const reason = 'Automated review: please include a real entry file and clearer listing copy before resubmitting.';
      await admin.getByRole('textbox', { name: /Reason/ }).fill(reason);
      await admin.getByRole('button', { name: 'Reject submission' }).click();
      await expect(admin.getByText(/rejected/i).first()).toBeVisible({ timeout: 20_000 });
      await expect(admin.getByText(reason).first()).toBeVisible();
    } finally {
      await adminContext.close();
    }

    // The developer sees the rejection reason and can queue a replacement.
    await dev.goto(firstUrl);
    await expect(dev.getByText('Rejected by Cartel Studio')).toBeVisible();
    await expect(dev.getByText(/entry file and clearer listing copy/).first()).toBeVisible();
    await dev.getByRole('button', { name: 'Resubmit a new build' }).click();
    await expect(dev.getByText(/Resubmit E2E Reject/)).toBeVisible();
    const files = dev.locator('input[type=file]');
    await files.nth(0).setInputFiles(ASSETS.package);
    await files.nth(2).setInputFiles(ASSETS.cover);
    await files.nth(3).setInputFiles(ASSETS.banner);
    await submitUploadForm(dev, 'Submit new build');
    await expect(dev).not.toHaveURL(firstUrl, { timeout: 30_000 });
    await expect(dev.getByText(/pending/i).first()).toBeVisible();
  });
});
