import { expect, test, type Browser, type Page } from '@playwright/test';
import { createVerifiedUser, signIn, signOut, en } from './helpers';
import { totp } from './totp';
import { getSettings, updateSettings } from '@/server/settings/service';
import { closeDb } from '@/server/db';
import { THEME_STORAGE_KEY } from '@/lib/theme';

const HYDRATION_ERROR = /hydrat|server-rendered html|server rendered html|minified react error/i;

/** Attaches browser error collectors and returns a function that asserts none were seen. */
function collectBrowserErrors(page: Page): () => void {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error' && HYDRATION_ERROR.test(msg.text())) {
      problems.push(`console: ${msg.text()}`);
    }
  });
  return () => expect(problems, 'no pageerror or hydration console errors').toEqual([]);
}

/** Runs a signed-out check against a non-default site theme, restoring the fixture afterwards. */
async function withNonDefaultSiteTheme(
  browser: Browser,
  baseURL: string | undefined,
  run: (page: Page) => Promise<void>,
): Promise<void> {
  const original = await getSettings();
  try {
    await updateSettings({ defaultTheme: 'ravn' });
    const context = await browser.newContext({ baseURL });
    const page = await context.newPage();
    try {
      await run(page);
    } finally {
      await context.close();
    }
  } finally {
    try {
      await updateSettings({ defaultTheme: original.defaultTheme });
    } finally {
      await closeDb();
    }
  }
}

test('API tokens: create, list and revoke', async ({ page }) => {
  await createVerifiedUser(page, 'settings-tokens');
  await page.goto('/settings');
  const section = page.locator('#tokens');

  await section.locator('input[type="checkbox"]').evaluateAll((boxes) => {
    for (const box of boxes) {
      if (!(box as HTMLInputElement).checked) (box as HTMLInputElement).click();
    }
  });
  await section.locator('input:not([type="checkbox"])').first().fill('E2E token');
  await section.getByRole('button', { name: en.settings.tokens.create }).click();

  const raw = await section.locator('code.break-all').textContent();
  expect(raw).toMatch(/^kilder_pat_/);
  await expect(section.getByText('E2E token')).toBeVisible();
  await expect(section.getByText('read:items', { exact: true })).toBeVisible();

  await section.getByRole('button', { name: en.settings.tokens.revoke }).click();
  await expect(section.getByText(en.settings.tokens.revoked)).toBeVisible();
  await expect(section.getByRole('button', { name: en.settings.tokens.revoke })).toHaveCount(0);
});

test('feed URLs rotate and the old URL stops working', async ({ page, request }) => {
  await createVerifiedUser(page, 'settings-feeds');
  await page.goto('/settings');
  const section = page.locator('#feeds');
  const rssInput = section.locator('input').first();
  const oldUrl = await rssInput.inputValue();
  expect(oldUrl).toMatch(/\/feeds\/kf_[^/]+\/rss\.xml$/);

  const oldResponse = await request.get(oldUrl);
  expect(oldResponse.status()).toBe(200);
  expect(await oldResponse.text()).toContain('<rss');

  await section.getByRole('button', { name: en.settings.feeds.regenerate }).click();
  await expect(rssInput).not.toHaveValue(oldUrl);
  const newUrl = await rssInput.inputValue();
  expect(newUrl).not.toBe(oldUrl);

  expect((await request.get(oldUrl)).status()).toBe(404);
  const newResponse = await request.get(newUrl);
  expect(newResponse.status()).toBe(200);
  expect(await newResponse.text()).toContain('<rss');
});

test('MFA: enable, sign in with backup code and TOTP, appearance persists', async ({ page }) => {
  const { email, password } = await createVerifiedUser(page, 'settings-mfa');
  await page.goto('/settings');
  const mfa = page.locator('#mfa');

  await mfa.getByRole('button', { name: en.settings.mfa.enable }).click();
  await mfa.locator('input[type="password"]').fill(password);
  await mfa.getByRole('button', { name: en.settings.mfa.enable }).click();

  const secret = (await mfa.locator('code.select-all').textContent())?.trim() ?? '';
  expect(secret.length).toBeGreaterThan(10);
  await mfa.locator('input[autocomplete="one-time-code"]').fill(totp(secret));
  await mfa.getByRole('button', { name: en.settings.mfa.activate }).click();
  await expect(mfa.getByRole('heading', { name: en.settings.mfa.backupTitle })).toBeVisible();
  const backupCodes = await mfa.locator('ul li').allTextContents();
  expect(backupCodes.length).toBeGreaterThan(0);
  await mfa.getByRole('button', { name: en.settings.mfa.done }).click();
  await expect(mfa.getByText(en.settings.mfa.statusOn)).toBeVisible();

  // Appearance persists in the profile.
  const appearance = page.locator('#appearance');
  await appearance.getByLabel(en.settings.appearance.theme).selectOption('nordlys');
  await appearance.getByLabel(en.settings.appearance.mode).selectOption('light');
  await appearance.getByLabel(en.settings.appearance.width).selectOption('wide');
  await appearance.getByRole('button', { name: en.settings.appearance.save }).click();
  await expect(appearance.getByText(en.settings.appearance.saved)).toBeVisible();
  await page.reload();
  await expect(page.locator('#appearance').getByLabel(en.settings.appearance.theme)).toHaveValue('nordlys');
  await expect(page.locator('#appearance').getByLabel(en.settings.appearance.mode)).toHaveValue('light');
  await expect(page.locator('#appearance').getByLabel(en.settings.appearance.width)).toHaveValue('wide');

  // Sign in with a backup code.
  await signOut(page);
  await page.getByLabel(en.fields.email, { exact: true }).fill(email);
  await page.getByLabel(en.fields.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: en.auth.login.submit, exact: true }).click();
  await expect(page.getByRole('heading', { name: en.auth.login.mfaTitle })).toBeVisible();
  await page.getByRole('button', { name: en.auth.login.backupLink }).click();
  await page.getByLabel(en.fields.code, { exact: true }).fill(backupCodes[0]!.trim());
  await page.getByRole('button', { name: en.auth.login.backupSubmit }).click();
  await page.waitForURL((url) => new URL(url).pathname === '/');

  // Sign in with a TOTP code from the next window to avoid replay rejection.
  await signOut(page);
  await page.getByLabel(en.fields.email, { exact: true }).fill(email);
  await page.getByLabel(en.fields.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: en.auth.login.submit, exact: true }).click();
  await expect(page.getByRole('heading', { name: en.auth.login.mfaTitle })).toBeVisible();
  await page.getByLabel(en.fields.code, { exact: true }).fill(totp(secret, Date.now() + 30_000));
  await page.getByRole('button', { name: en.auth.login.verify }).click();
  await page.waitForURL((url) => new URL(url).pathname === '/');
  await expect(page.getByRole('heading', { name: en.overview.title })).toBeVisible();
});

test('saved appearance survives bootstrap in a fresh context with no storage', async ({
  page,
  browser,
  baseURL,
}) => {
  const { email, password } = await createVerifiedUser(page, 'theme-survive');
  await page.goto('/settings');
  const appearance = page.locator('#appearance');
  await appearance.getByLabel(en.settings.appearance.theme).selectOption('ravn');
  await appearance.getByLabel(en.settings.appearance.mode).selectOption('dark');
  await appearance.getByRole('button', { name: en.settings.appearance.save }).click();
  await expect(appearance.getByText(en.settings.appearance.saved)).toBeVisible();

  // A fresh context keeps the signed-in profile preference but has no stored kilder_theme object.
  const context = await browser.newContext({ baseURL });
  const freshPage = await context.newPage();
  const stop = collectBrowserErrors(freshPage);
  try {
    await signIn(freshPage, email, password);
    const html = freshPage.locator('html');
    await expect(html).toHaveAttribute('data-k-theme', 'ravn');
    await expect(html).toHaveAttribute('data-k-mode', 'dark');
    await freshPage.waitForTimeout(500); // let hydration commit before asserting no errors
    stop();
  } finally {
    await context.close();
  }
});

test('signed-out fresh context preserves a non-default site theme', async ({ browser, baseURL }) => {
  await withNonDefaultSiteTheme(browser, baseURL, async (page) => {
    const stop = collectBrowserErrors(page);
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-k-theme', 'ravn');
    await page.waitForTimeout(500);
    stop();
  });
});

test('a one-field stored appearance object overrides only that field', async ({ browser, baseURL }) => {
  await withNonDefaultSiteTheme(browser, baseURL, async (page) => {
    await page.addInitScript(
      ({ key }) => {
        try {
          localStorage.setItem(key, '{"mode":"light"}');
        } catch {
          // storage can be unavailable on the initial about:blank document
        }
      },
      { key: THEME_STORAGE_KEY },
    );
    const stop = collectBrowserErrors(page);
    await page.goto('/');
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-k-theme', 'ravn');
    await expect(html).toHaveAttribute('data-k-mode', 'light');
    await page.waitForTimeout(500);
    stop();
  });
});

test('push support hydrates without a mismatch in a supported browser', async ({ page }) => {
  await createVerifiedUser(page, 'push-supported');
  const stop = collectBrowserErrors(page);
  await page.goto('/settings');

  // After mounted capability detection, the controls become usable.
  await expect(page.getByRole('button', { name: en.settings.push.enable })).toBeVisible();
  await page.waitForTimeout(500);
  stop();
});

test('an unsupported browser keeps push notifications disabled without hydration errors', async ({ page }) => {
  // Remove the Web Push APIs before any page loads to simulate an unsupported browser.
  await page.addInitScript(() => {
    const w = window as unknown as { PushManager?: unknown; Notification?: unknown };
    delete w.PushManager;
    delete w.Notification;
    const n = navigator as unknown as { serviceWorker?: unknown };
    delete n.serviceWorker;
  });
  await createVerifiedUser(page, 'push-unsupported');
  const stop = collectBrowserErrors(page);
  await page.goto('/settings');

  await expect(page.getByText(en.settings.push.unsupported)).toBeVisible();
  await expect(page.getByRole('button', { name: en.settings.push.enable })).toHaveCount(0);
  await page.waitForTimeout(500);
  stop();
});
