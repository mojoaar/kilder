import { expect, test } from '@playwright/test';
import { en } from './helpers';

test('privacy page is public and linked from the footer', async ({ page }) => {
  await page.goto('/');
  await page.locator('footer').getByRole('link', { name: en.footer.privacy }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole('heading', { level: 1, name: en.privacy.title })).toBeVisible();
  await expect(page.getByText(en.privacy.effective)).toBeVisible();
  await expect(page.getByRole('heading', { name: en.privacy.summaryTitle })).toBeVisible();

  await page.goto('/da/privacy');
  await expect(page.locator('article header h1')).toBeVisible();
});
