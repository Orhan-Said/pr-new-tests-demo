import { expect, test } from '@playwright/test';

test.describe('home page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('has the app title', async ({ page }) => {
    await expect(page).toHaveTitle('Demo app');
  });

  test('shows the main heading', async ({ page }) => {
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Demo app');
  });

  test('shows the intro text', async ({ page }) => {
    await expect(page.locator('#intro')).toContainText('new-tests workflow');
  });

  test('theme button starts unpressed', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Dark mode' })).toHaveAttribute('aria-pressed', 'false');
  });

  test('theme button toggles dark mode on', async ({ page }) => {
    await page.getByRole('button', { name: 'Dark mode' }).click();
    await expect(page.locator('body')).toHaveAttribute('data-theme', 'dark');
  });

  test('theme button toggles back to light', async ({ page }) => {
    const button = page.getByRole('button', { name: 'Dark mode' });
    await button.click();
    await button.click();
    await expect(page.locator('body')).toHaveAttribute('data-theme', 'light');
    await expect(button).toHaveAttribute('aria-pressed', 'false');
  });
});
