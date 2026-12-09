import { expect, test } from '@playwright/test';

test.describe('counter', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/counter.html');
  });

  test('starts at zero', async ({ page }) => {
    await expect(page.locator('#count')).toHaveText('0');
  });

  test('increments by one', async ({ page }) => {
    await page.getByRole('button', { name: 'Increment' }).click();
    await expect(page.locator('#count')).toHaveText('1');
  });

  test('increments several times', async ({ page }) => {
    const inc = page.getByRole('button', { name: 'Increment' });
    await inc.click();
    await inc.click();
    await inc.click();
    await expect(page.locator('#count')).toHaveText('3');
  });

  test('decrements after incrementing', async ({ page }) => {
    await page.getByRole('button', { name: 'Increment' }).click();
    await page.getByRole('button', { name: 'Increment' }).click();
    await page.getByRole('button', { name: 'Decrement' }).click();
    await expect(page.locator('#count')).toHaveText('1');
  });

  test('does not go below zero', async ({ page }) => {
    await page.getByRole('button', { name: 'Decrement' }).click();
    await expect(page.locator('#count')).toHaveText('0');
  });

  test('reset returns to zero', async ({ page }) => {
    await page.getByRole('button', { name: 'Increment' }).click();
    await page.getByRole('button', { name: 'Reset' }).click();
    await expect(page.locator('#count')).toHaveText('0');
  });

  test('uses the step size', async ({ page }) => {
    await page.getByLabel('Step').fill('5');
    await page.getByRole('button', { name: 'Increment' }).click();
    await expect(page.locator('#count')).toHaveText('5');
  });
});
