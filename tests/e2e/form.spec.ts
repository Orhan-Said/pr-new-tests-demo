import { expect, test, type Page } from '@playwright/test';

async function fillValid(page: Page) {
  await page.getByLabel('Name').fill('Ada');
  await page.getByLabel('Email').fill('ada@example.com');
  await page.getByLabel('I accept the terms').check();
}

test.describe('sign-up form', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/form.html');
  });

  test('shows no errors before submit', async ({ page }) => {
    await expect(page.locator('.error:visible')).toHaveCount(0);
  });

  test('requires a name', async ({ page }) => {
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.locator('#name-error')).toBeVisible();
  });

  test('rejects an invalid email', async ({ page }) => {
    await page.getByLabel('Email').fill('not-an-email');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.locator('#email-error')).toHaveText('Enter a valid email.');
  });

  test('requires the terms checkbox', async ({ page }) => {
    await page.getByLabel('Name').fill('Ada');
    await page.getByLabel('Email').fill('ada@example.com');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.locator('#terms-error')).toBeVisible();
  });

  test('submits with valid data', async ({ page }) => {
    await fillValid(page);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByRole('status')).toHaveText('Welcome, Ada. Plan: free.');
  });

  test('keeps the chosen plan', async ({ page }) => {
    await fillValid(page);
    await page.getByLabel('Plan').selectOption('pro');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByRole('status')).toContainText('Plan: pro.');
  });

  test('hides the form after success', async ({ page }) => {
    await fillValid(page);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.locator('#signup')).toBeHidden();
  });

  test('clears an error once fixed', async ({ page }) => {
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.locator('#name-error')).toBeVisible();
    await fillValid(page);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.locator('#name-error')).toBeHidden();
  });
});

// Keyboard-only paths. Older note: test('tab order') lived in a manual checklist.
test.describe('sign-up form with the keyboard', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/form.html');
  });

  test(
    'submits with Enter from the email field after filling every field',
    async ({ page }) => {
      await page.getByLabel('Name').fill('Grace');
      await page.getByLabel('I accept the terms').check();
      await page.getByLabel('Email').fill('grace@example.com');
      await page.getByLabel('Email').press('Enter');
      await expect(page.getByRole('status')).toHaveText('Welcome, Grace. Plan: free.');
    },
  );

  test('space toggles the terms checkbox', async ({ page }) => {
    await page.getByLabel('I accept the terms').focus();
    await page.keyboard.press('Space');
    await expect(page.getByLabel('I accept the terms')).toBeChecked();
  });
});
