import { expect, test } from '@playwright/test';
import { API } from './helpers';

test.describe('authentication', () => {
  test('login offers Google and email sign-in side by side', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByText('Welcome back')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();

    const card = page.locator('.auth-card');
    await expect(card.getByRole('button', { name: /Continue with Google/ })).toBeVisible();
    await expect(card.getByLabel('Email')).toBeVisible();
    await expect(card.getByLabel('Password')).toBeVisible();
    await expect(card.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
    await expect(card.getByText('or use email')).toBeVisible();
  });

  test('register offers Google and email sign-up side by side', async ({ page }) => {
    await page.goto('/register');
    await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();

    const card = page.locator('.auth-card');
    await expect(card.getByRole('button', { name: /Sign up with Google/ })).toBeVisible();
    await expect(card.getByLabel('Display name')).toBeVisible();
    await expect(card.getByRole('button', { name: 'Create account', exact: true })).toBeVisible();
  });

  test('the Google endpoint rejects forged ID tokens', async ({ request }) => {
    const response = await request.post(`${API}/api/auth/google`, {
      data: { idToken: 'x'.repeat(40) },
    });
    expect(response.status()).toBe(401);
    expect((await response.json()).code).toBe('invalid_google_token');
  });
});
