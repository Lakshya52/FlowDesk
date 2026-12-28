import { test, expect } from '@playwright/test';

for (const equalLayers of [false, true]) {
  test(`Escape closes only the top modal (${equalLayers ? 'equal z-index' : 'higher z-index'})`, async ({ page }) => {
    await page.goto(`/tests/fixtures/modal-stack.html${equalLayers ? '?equal' : ''}`);
    const lower = page.getByRole('heading', { name: 'Lower modal' });
    const upper = page.getByRole('heading', { name: 'Upper modal' });
    await expect(lower).toBeVisible();
    await expect(upper).toBeVisible();

    await page.keyboard.press('Enter');
    await expect(upper).toBeVisible();
    await page.getByRole('button', { name: 'Update callback' }).click();
    await page.keyboard.press('Escape');
    await expect(upper).toHaveCount(0);
    await expect(lower).toBeVisible();
    await expect(page.locator('output')).toHaveText('Upper revision 1');
    await expect(page.locator('body')).toHaveCSS('overflow', 'hidden');
    await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', repeat: true })));
    await expect(lower).toBeVisible();

    await page.getByRole('button', { name: 'Reopen upper modal' }).click();
    await expect(upper).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(upper).toHaveCount(0);
    await expect(lower).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(lower).toHaveCount(0);
    await expect(page.locator('body')).toHaveCSS('overflow', 'auto');
  });
}
