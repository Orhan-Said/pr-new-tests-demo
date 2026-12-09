import { expect, test } from '@playwright/test';

const paths = ['/', '/counter.html', '/todo.html', '/form.html'];

test('every page declares its language', async ({ page }) => {
  for (const path of paths) {
    await page.goto(path);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  }
});

test('every page has exactly one h1', async ({ page }) => {
  for (const path of paths) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  }
});

test('every button has an accessible name', async ({ page }) => {
  for (const path of paths) {
    await page.goto(path);
    for (const button of await page.getByRole('button').all()) {
      expect((await button.textContent())?.trim() || (await button.getAttribute('aria-label'))).toBeTruthy();
    }
  }
});
