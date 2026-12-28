import { expect, test } from '@playwright/test';
import { createVerifiedUser, signOut, uniqueEmail, en } from './helpers';

const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? 'admin@example.test';

test('normal user is redirected away from admin', async ({ page }) => {
  await createVerifiedUser(page, 'admin-redirect');
  await page.goto('/admin');
  await expect(page).not.toHaveURL(/\/admin$/);
  await expect(page.getByRole('heading', { name: en.overview.title })).toBeVisible();
  await signOut(page);
});

test('admin dashboard: users, settings, registration gate, run now', async ({ page, request, baseURL }) => {
  const normal = await createVerifiedUser(page, 'admin-target', { name: 'Normal User' });
  await signOut(page);

  // First account with ADMIN_EMAIL becomes admin.
  await createVerifiedUser(page, 'admin-owner', { name: 'Admin Owner', email: ADMIN_EMAIL });
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: en.admin.title })).toBeVisible();
  await expect(page.getByText(en.admin.stats.runs24h)).toBeVisible();
  await expect(page.getByRole('heading', { name: en.admin.settings.title })).toBeVisible();

  await page.goto('/admin/users');
  await expect(page.getByRole('heading', { name: en.admin.users.title })).toBeVisible();
  const createForm = page.locator('article', { has: page.getByRole('heading', { name: en.admin.users.createTitle }) });
  const createdEmail = uniqueEmail('admin-created');
  await createForm.locator('input[name="name"]').fill('Created User');
  await createForm.locator('input[name="email"]').fill(createdEmail);
  await createForm.locator('input[name="password"]').fill('password123');
  await createForm.getByRole('button', { name: en.admin.users.createSubmit }).click();
  await expect(createForm.getByText(en.admin.users.created)).toBeVisible();
  await expect(page.locator('tr', { hasText: createdEmail })).toBeVisible();
  const usersSection = page.locator('article');
  const targetRow = usersSection.locator('tr', { hasText: normal.email });
  const ownerRow = usersSection.locator('tr', { hasText: ADMIN_EMAIL });
  await expect(targetRow).toBeVisible();
  await expect(ownerRow.locator('select')).toHaveValue('admin');

  // Promote and demote the normal user (selects are uncontrolled, so confirm via reload).
  await targetRow.locator('select').selectOption('admin');
  await page.waitForTimeout(1000);
  await page.reload();
  await expect(page.locator('tr', { hasText: normal.email }).locator('select')).toHaveValue('admin');
  await page.locator('tr', { hasText: normal.email }).locator('select').selectOption('user');
  await page.waitForTimeout(1000);
  await page.reload();
  await expect(page.locator('tr', { hasText: normal.email }).locator('select')).toHaveValue('user');

  // Last admin cannot be demoted.
  await page.locator('tr', { hasText: ADMIN_EMAIL }).locator('select').selectOption('user');
  await expect(page.getByText(en.admin.users.errors.last_admin)).toBeVisible();
  await expect(page.locator('tr', { hasText: ADMIN_EMAIL }).locator('select')).toHaveValue('admin');
  await page.reload();
  await expect(page.locator('tr', { hasText: ADMIN_EMAIL }).locator('select')).toHaveValue('admin');

  // Site settings: rename and close registration.
  await page.goto('/admin');
  const settingsForm = page.locator('article', { has: page.getByRole('heading', { name: en.admin.settings.title }) });
  await settingsForm.locator('input[name="siteName"]').fill('Kilder E2E');
  await settingsForm.locator('input[name="registrationOpen"]').uncheck();
  await settingsForm.getByRole('button', { name: en.admin.settings.save }).click();
  await expect(settingsForm.getByText(en.admin.settings.saved)).toBeVisible();
  await page.reload();
  await expect(page.locator('input[name="siteName"]')).toHaveValue('Kilder E2E');
  await expect(page.locator('input[name="registrationOpen"]')).not.toBeChecked();

  const seasonalCheckbox = page.locator('input[name="seasonalEffects"][type="checkbox"]');
  const originalSeasonal = await seasonalCheckbox.isChecked();

  try {
    // Seasonal effects: hidden false + checked true must save enabled, unrelated saves keep it, unchecking disables it.
    await seasonalCheckbox.check();
    await settingsForm.getByRole('button', { name: en.admin.settings.save }).click();
    await expect(settingsForm.getByText(en.admin.settings.saved)).toBeVisible();
    await page.reload();
    await expect(seasonalCheckbox).toBeChecked();

    await settingsForm.locator('input[name="siteName"]').fill('Kilder E2E Seasonal');
    await settingsForm.getByRole('button', { name: en.admin.settings.save }).click();
    await expect(settingsForm.getByText(en.admin.settings.saved)).toBeVisible();
    await page.reload();
    await expect(seasonalCheckbox).toBeChecked();

    await seasonalCheckbox.uncheck();
    await settingsForm.getByRole('button', { name: en.admin.settings.save }).click();
    await expect(settingsForm.getByText(en.admin.settings.saved)).toBeVisible();
    await page.reload();
    await expect(seasonalCheckbox).not.toBeChecked();

    // Turnstile keys save while disabled, then persist when enabled without resubmitting the secret.
    const turnstileCheckbox = page.locator('input[name="turnstileEnabled"][type="checkbox"]');
    await page.locator('input[name="turnstileSiteKey"]').fill('site-key-e2e');
    await page.locator('input[name="turnstileSecretKey"]').fill('secret-key-e2e');
    await settingsForm.getByRole('button', { name: en.admin.settings.save }).click();
    await expect(settingsForm.getByText(en.admin.settings.saved)).toBeVisible();
    await page.reload();
    await expect(page.locator('input[name="turnstileSiteKey"]')).toHaveValue('site-key-e2e');
    await expect(page.locator('input[name="turnstileSecretKey"]')).toHaveAttribute(
      'placeholder',
      en.admin.settings.turnstileSecretKeySet,
    );
    await expect(turnstileCheckbox).not.toBeChecked();

    await turnstileCheckbox.check();
    await settingsForm.getByRole('button', { name: en.admin.settings.save }).click();
    await expect(settingsForm.getByText(en.admin.settings.saved)).toBeVisible();
    await page.reload();
    await expect(turnstileCheckbox).toBeChecked();
    await expect(page.locator('input[name="turnstileSecretKey"]')).toHaveValue('');

    await turnstileCheckbox.uncheck();
    await settingsForm.getByRole('button', { name: en.admin.settings.save }).click();
    await expect(settingsForm.getByText(en.admin.settings.saved)).toBeVisible();
    await page.reload();
    await expect(turnstileCheckbox).not.toBeChecked();

    // Run now button is present for each source on /admin/sources (the scrape itself is covered by unit tests).
    await page.goto('/admin/sources');
    const healthArticle = page.locator('article', { has: page.getByRole('heading', { name: en.admin.health.title }) });
    const drRow = healthArticle
      .locator('tr')
      .filter({ has: page.getByRole('cell', { name: 'DR', exact: true }) });
    await expect(drRow.getByRole('button', { name: en.admin.health.runNow })).toBeVisible();

    // Signed-out visitor sees closed registration notice; API signup is rejected.
    await signOut(page);
    await page.goto('/signup');
    await expect(page.getByText(en.auth.signup.closed)).toBeVisible();
    const apiResponse = await request.post('/api/auth/sign-up/email', {
      data: { name: 'Blocked', email: uniqueEmail('blocked'), password: 'password123' },
      headers: { Origin: baseURL ?? 'http://127.0.0.1:3100' },
    });
    expect(apiResponse.status()).toBe(403);
  } finally {
    // Restore settings so other specs can sign up.
    await page.goto('/login');
    await page.getByLabel(en.fields.email, { exact: true }).fill(ADMIN_EMAIL);
    await page.getByLabel(en.fields.password, { exact: true }).fill('password123');
    await page.getByRole('button', { name: en.auth.login.submit, exact: true }).click();
    await page.waitForURL((url) => new URL(url).pathname === '/');
    await page.goto('/admin');
    await page.locator('input[name="siteName"]').fill('Kilder');
    await page.locator('input[name="registrationOpen"]').check();
    await page.locator('input[name="turnstileEnabled"][type="checkbox"]').uncheck();
    await page.locator('input[name="turnstileSiteKey"]').fill('');
    const clearTurnstileSecret = page.locator('input[name="clearTurnstileSecretKey"]');
    if (await clearTurnstileSecret.count()) await clearTurnstileSecret.check();
    if (originalSeasonal) await seasonalCheckbox.check();
    else await seasonalCheckbox.uncheck();
    await page.getByRole('button', { name: en.admin.settings.save }).click();
    await expect(page.getByText(en.admin.settings.saved)).toBeVisible();
  }
  await page.goto('/signup');
  await expect(page.getByRole('button', { name: en.auth.signup.submit, exact: true })).toBeVisible();
});
