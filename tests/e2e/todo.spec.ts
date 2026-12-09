import { expect, test, type Page } from '@playwright/test';

async function addItem(page: Page, text: string) {
  await page.getByLabel('New item').fill(text);
  await page.getByRole('button', { name: 'Add' }).click();
}

test.describe('todo list', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/todo.html');
  });

  test('shows the empty state', async ({ page }) => {
    await expect(page.locator('#empty')).toBeVisible();
    await expect(page.locator('#remaining')).toHaveText('0');
  });

  test('adds an item', async ({ page }) => {
    await addItem(page, 'Buy milk');
    await expect(page.getByRole('listitem')).toHaveCount(1);
    await expect(page.getByRole('listitem')).toContainText('Buy milk');
  });

  test('ignores blank input', async ({ page }) => {
    await addItem(page, '   ');
    await expect(page.getByRole('listitem')).toHaveCount(0);
  });

  test('clears the input after adding', async ({ page }) => {
    await addItem(page, 'Write tests');
    await expect(page.getByLabel('New item')).toHaveValue('');
  });

  test('counts remaining items', async ({ page }) => {
    await addItem(page, 'One');
    await addItem(page, 'Two');
    await expect(page.locator('#remaining')).toHaveText('2');
  });

  test('marks an item done', async ({ page }) => {
    await addItem(page, 'Walk');
    await page.getByLabel('Done: Walk').check();
    await expect(page.locator('#remaining')).toHaveText('0');
    await expect(page.locator('.done')).toHaveText('Walk');
  });

  test('deletes an item', async ({ page }) => {
    await addItem(page, 'Delete me');
    await page.getByRole('button', { name: 'Delete Delete me' }).click();
    await expect(page.getByRole('listitem')).toHaveCount(0);
    await expect(page.locator('#empty')).toBeVisible();
  });

  test('clear done removes finished items', async ({ page }) => {
    await addItem(page, 'Keep');
    await addItem(page, 'Finish');
    await page.getByLabel('Done: Finish').check();
    await page.getByRole('button', { name: 'Clear done' }).click();
    await expect(page.getByRole('listitem')).toHaveCount(1);
    await expect(page.getByRole('listitem')).toContainText('Keep');
  });

  test('active filter hides done items', async ({ page }) => {
    await addItem(page, 'Open');
    await addItem(page, 'Closed');
    await page.getByLabel('Done: Closed').check();
    await page.getByRole('button', { name: 'Active' }).click();
    await expect(page.getByRole('listitem')).toHaveCount(1);
    await expect(page.getByRole('listitem')).toContainText('Open');
  });

  test('done filter shows only done items', async ({ page }) => {
    await addItem(page, 'Open');
    await addItem(page, 'Closed');
    await page.getByLabel('Done: Closed').check();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(page.getByRole('listitem')).toHaveCount(1);
    await expect(page.getByRole('listitem')).toContainText('Closed');
  });

  test('all filter shows every item again', async ({ page }) => {
    await addItem(page, 'Open');
    await addItem(page, 'Closed');
    await page.getByLabel('Done: Closed').check();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await page.getByRole('button', { name: 'All' }).click();
    await expect(page.getByRole('listitem')).toHaveCount(2);
    await expect(page.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
  });
});
