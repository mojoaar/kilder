import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

// Must stay in sync with src/i18n/routing.ts LOCALES (en at `/`, others prefixed).
const LOCALES = ['en', 'da', 'de', 'es', 'it', 'fr', 'sv', 'no'] as const;

function offlineTitle(locale: (typeof LOCALES)[number]): string {
  const raw = JSON.parse(
    readFileSync(path.join(import.meta.dirname, '..', 'messages', `${locale}.json`), 'utf8'),
  ) as { pwa: { offlineTitle: string } };
  return raw.pwa.offlineTitle;
}

/**
 * Waits for the service worker to finish installing and pre-caching, then to
 * control this client. Uses ready/controller conditions rather than a fixed
 * sleep: `ready` resolves only once the active worker has finished its install
 * (which is where the pre-cache runs), and the controllerchange listener covers
 * the worker's `clients.claim()`.
 */
async function waitForServiceWorker(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((resolve) => {
        navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true });
      });
    }
  });
  // The first load's assets were fetched before the worker took control, so
  // reload once to let them pass through (and be cached by) the worker.
  await page.reload();
}

test('offline fallback is localized for every supported locale', async ({ page }) => {
  await waitForServiceWorker(page);

  const staticAsset = await page.evaluate(() => {
    const script = document.querySelector<HTMLScriptElement>('script[src^="/_next/static/"]');
    if (script?.src) return script.src;
    const link = document.querySelector<HTMLLinkElement>('link[rel="stylesheet"][href^="/_next/static/"]');
    return link?.href ?? null;
  });

  await page.context().setOffline(true);

  // Each supported locale route falls back to its own localized offline page.
  for (const locale of LOCALES) {
    const route = locale === 'en' ? '/' : `/${locale}`;
    await page.goto(route);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(offlineTitle(locale));
  }

  // Unknown and non-locale paths fall back to English, never a locale guessed
  // from the path (`/dashboard` shares a `/da` prefix but is not a locale).
  await page.goto('/unknown/path');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(offlineTitle('en'));
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(offlineTitle('en'));

  // Inherited Object property names as the first segment are not locale keys.
  for (const pathname of ['/constructor', '/toString', '/hasOwnProperty', '/valueOf', '/__proto__']) {
    await page.goto(pathname);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(offlineTitle('en'));
  }

  // Allowlisted static assets are still served from cache while offline.
  if (staticAsset) {
    const ok = await page.evaluate((url) => fetch(url).then((r) => r.ok).catch(() => false), staticAsset);
    expect(ok, `static asset ${staticAsset} served from cache offline`).toBe(true);
  }
});
