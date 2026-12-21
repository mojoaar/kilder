import { expect, test } from '@playwright/test';
import {
  PASSWORD,
  da,
  en,
  latestMail,
  signIn,
  signUp,
  uniqueEmail,
  urlFromMail,
  verifyLatestEmail,
} from './helpers';

test('signup requires verification before login', async ({ page }) => {
  const email = uniqueEmail('auth-verify');
  await signUp(page, { email, name: 'Verify Me' });
  await expect(page.getByRole('heading', { name: en.auth.signup.successTitle })).toBeVisible();

  await page.goto('/login');
  await page.getByLabel(en.fields.email, { exact: true }).fill(email);
  await page.getByLabel(en.fields.password, { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: en.auth.login.submit, exact: true }).click();
  await expect(page.locator('p[role="alert"]')).toHaveText(en.auth.login.error);

  await verifyLatestEmail(page);
  await signIn(page, email);
  await expect(page.getByRole('heading', { name: en.overview.title })).toBeVisible();
});

test('Danish signup page uses Danish copy', async ({ page }) => {
  await page.goto('/da/signup');
  await expect(page.getByRole('heading', { name: da.auth.signup.title })).toBeVisible();
  await expect(page.getByRole('button', { name: da.auth.signup.submit, exact: true })).toBeVisible();
});

test('forgot and reset password flow', async ({ page }) => {
  const email = uniqueEmail('auth-reset');
  await signUp(page, { email });
  await verifyLatestEmail(page);

  await page.goto('/forgot-password');
  await page.getByLabel(en.fields.email, { exact: true }).fill(email);
  await page.getByRole('button', { name: en.auth.forgot.submit, exact: true }).click();
  await expect(page.getByRole('heading', { name: en.auth.forgot.sentTitle })).toBeVisible();

  const resetUrl = urlFromMail(latestMail(), '/api/auth/reset-password');
  await page.goto(resetUrl);
  await expect(page.getByRole('heading', { name: en.auth.reset.title })).toBeVisible();
  const newPassword = 'new-password-456';
  await page.getByLabel(en.fields.newPassword, { exact: true }).fill(newPassword);
  await page.locator('input[name="confirm"]').fill(newPassword);
  await page.getByRole('button', { name: en.auth.reset.submit, exact: true }).click();
  await page.waitForURL(/\/login$/);

  await signIn(page, email, newPassword);
  await expect(page.getByRole('heading', { name: en.overview.title })).toBeVisible();
});
