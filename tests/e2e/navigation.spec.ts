import { expect, test } from '@playwright/test';

const pages = [
  { link: 'Counter', path: '/counter.html', heading: 'Counter' },
  { link: 'Todo', path: '/todo.html', heading: 'Todo' },
  { link: 'Sign up', path: '/form.html', heading: 'Sign up' },
];

test.describe('main navigation', () => {
  for (const target of pages) {
    test(`opens the ${target.link} page`, async ({ page }) => {
      await page.goto('/');
      await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: target.link }).click();
      await expect(page).toHaveURL(target.path);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(target.heading);
    });
  }

  test('home link returns to the start page', async ({ page }) => {
    await page.goto('/todo.html');
    await page.getByRole('link', { name: 'Home' }).click();
    await expect(page).toHaveURL('/');
  });
});

test('unknown path shows the not-found page', async ({ page }) => {
  const response = await page.goto('/missing.html');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
});

test('not-found page links home', async ({ page }) => {
  await page.goto('/missing.html');
  await page.getByRole('link', { name: 'Home' }).click();
  await expect(page).toHaveTitle('Demo app');
});
