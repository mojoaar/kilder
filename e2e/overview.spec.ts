import { expect, test } from '@playwright/test';
import { createVerifiedUser, signOut, en, da } from './helpers';

test('subscribe, card modes, filter, locale, theme and mobile menu', async ({ page }) => {
  await createVerifiedUser(page, 'overview');

  // New account starts empty with a prompt to pick sources.
  await expect(page.getByRole('heading', { name: en.overview.emptyTitle })).toBeVisible();
  await page.getByRole('link', { name: en.overview.pickSources }).click();
  await page.waitForURL(/\/sources$/);

  const drRow = page.locator('li', { has: page.getByRole('heading', { name: 'DR', exact: true }) });
  const tv2Row = page.locator('li', { has: page.getByRole('heading', { name: 'TV2', exact: true }) });
  await drRow.getByRole('button', { name: en.sources.subscribe }).click();
  await expect(drRow.getByRole('button', { name: en.sources.unsubscribe })).toBeVisible();
  await tv2Row.getByRole('button', { name: en.sources.subscribe }).click();
  await expect(tv2Row.getByRole('button', { name: en.sources.unsubscribe })).toBeVisible();

  // Teaser mode for DR only (new subscriptions default to headline + teaser).
  await tv2Row.getByRole('combobox').selectOption('headline');
  await expect(tv2Row.getByRole('combobox')).toHaveValue('headline');
  await drRow.getByRole('combobox').selectOption('teaser');
  await page.waitForTimeout(1000);
  await expect(drRow.getByRole('combobox')).toHaveValue('teaser');
  await page.reload();
  await expect(drRow.getByRole('combobox')).toHaveValue('teaser');

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'DR: First test headline' })).toBeVisible();
  await expect(page.getByText('DR teaser one')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'TV2: First test headline' })).toBeVisible();
  await expect(page.getByText('TV2 teaser one')).toHaveCount(0);

  // Opening an article link marks it read automatically.
  const tv2Card = page.locator('article', { has: page.getByRole('heading', { name: 'TV2: First test headline' }) });
  await expect(tv2Card.getByRole('button', { name: en.overview.markRead })).toBeVisible();
  const [popup] = await Promise.all([
    page.waitForEvent('popup'),
    tv2Card.getByRole('link', { name: 'TV2: First test headline' }).click(),
  ]);
  await popup.close();
  await expect(tv2Card.getByRole('button', { name: en.overview.markUnread })).toBeVisible();
  await page.reload();
  await expect(
    page
      .locator('article', { has: page.getByRole('heading', { name: 'TV2: First test headline' }) })
      .getByRole('button', { name: en.overview.markUnread }),
  ).toBeVisible();

  // Source filter chip.
  await page.getByRole('link', { name: 'TV2', exact: true }).click();
  await page.waitForURL(/source=tv2/);
  await expect(page.getByRole('heading', { name: 'TV2: First test headline' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'DR: First test headline' })).toHaveCount(0);

  // German locale: left filter rail stays within its bounds and aligns with the first article.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/de');
  const railCard = page.locator('aside > div').nth(1);
  await expect(railCard).toBeVisible();
  const railOverflow = await railCard.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(railOverflow).toBeLessThanOrEqual(1);
  const asideBox = await page.locator('aside').boundingBox();
  const articleBox = await page.locator('article').first().boundingBox();
  expect(asideBox).not.toBeNull();
  expect(articleBox).not.toBeNull();
  expect(Math.abs(asideBox!.y - articleBox!.y)).toBeLessThanOrEqual(2);

  // Theme toggle persists across reload.
  await page.goto('/');
  const html = page.locator('html');
  const before = await html.getAttribute('data-k-mode');
  const after = before === 'dark' ? 'light' : 'dark';
  await page.getByRole('button', { name: en.theme.label }).click();
  await expect(html).toHaveAttribute('data-k-mode', after);
  await page.reload();
  await expect(html).toHaveAttribute('data-k-mode', after);

  // Mobile menu opens at phone width.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.locator(`summary[aria-label="${en.nav.menu}"]`).click();
  await expect(page.getByRole('link', { name: en.nav.sources, exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: en.nav.settings, exact: true })).toBeVisible();
  await signOut(page);

  // Locale switcher cycles through supported languages (en -> da -> de).
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.getByRole('link', { name: en.common.language }).click();
  await page.waitForURL(/\/da$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'da');
  await page.getByRole('link', { name: da.common.language }).click();
  await page.waitForURL(/\/de$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
});

test('locale switch preserves every overview query parameter', async ({ page }) => {
  await createVerifiedUser(page, 'locale-preserve');

  // Subscribe so the filter rail and search are present.
  await page.goto('/sources');
  const drRow = page.locator('li', { has: page.getByRole('heading', { name: 'DR', exact: true }) });
  await drRow.getByRole('button', { name: en.sources.subscribe }).click();
  await expect(drRow.getByRole('button', { name: en.sources.unsubscribe })).toBeVisible();

  // Apply a search, a source filter, a sort and a deterministic page parameter.
  const query = 'source=dr&q=test&sort=asc&page=2&cols=3';
  await page.goto(`/?${query}`);
  await expect(page.getByRole('link', { name: 'DR', exact: true })).toBeVisible();

  const original = new URLSearchParams(new URL(page.url()).search);
  expect(original.get('source')).toBe('dr');

  await page.getByRole('link', { name: en.common.language }).click();
  await page.waitForURL((url) => new URL(url).pathname === '/da');

  const next = new URL(page.url());
  expect(next.pathname).toBe('/da');
  const nextParams = next.searchParams;
  for (const [key, value] of original) {
    expect(nextParams.get(key), key).toBe(value);
  }
});
