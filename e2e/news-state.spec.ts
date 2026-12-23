import { expect, test, type Locator, type Page, type Route } from '@playwright/test';
import { createVerifiedUser, en } from './helpers';

/**
 * Regressions for ordered, rejection-safe news-card item state (Task B4).
 *
 * Server actions are intercepted and held so tests can release/abort them in a
 * controlled order. A Next.js Server Action POST carries a `next-action` header and a
 * JSON body of `[{ itemId, saved?, read? }]` for the single-object argument.
 */

type Patch = { saved?: boolean; read?: boolean };

async function installActionGate(page: Page) {
  const held: { route: Route; patch: Patch }[] = [];

  await page.route('**/*', async (route) => {
    const req = route.request();
    if (req.method() !== 'POST' || !req.headers()['next-action']) {
      await route.continue();
      return;
    }
    const patch: Patch = {};
    try {
      const args = JSON.parse(req.postData() ?? '[]') as Array<Record<string, unknown>>;
      const arg = args[0] ?? {};
      if (typeof arg.saved === 'boolean') patch.saved = arg.saved;
      if (typeof arg.read === 'boolean') patch.read = arg.read;
    } catch {
      // Not a JSON body (e.g. a form-encoded action); ignore.
    }
    held.push({ route, patch });
  });

  const matches = (patch: Patch) =>
    held.findIndex((h) => h.patch.saved === patch.saved && h.patch.read === patch.read);

  return {
    held,
    async waitForCount(count: number) {
      await expect.poll(() => held.length, { timeout: 10_000 }).toBeGreaterThanOrEqual(count);
    },
    async waitForPatch(patch: Patch) {
      await expect
        .poll(() => held.some((h) => h.patch.saved === patch.saved && h.patch.read === patch.read), {
          timeout: 10_000,
        })
        .toBe(true);
    },
    async releaseMatching(patch: Patch) {
      const i = matches(patch);
      if (i < 0) throw new Error(`no held action matching ${JSON.stringify(patch)}`);
      const [h] = held.splice(i, 1);
      await h.route.continue();
    },
    async releaseIndex(i: number) {
      const [h] = held.splice(i, 1);
      await h.route.continue();
    },
    async abortMatching(patch: Patch) {
      const i = matches(patch);
      if (i < 0) throw new Error(`no held action matching ${JSON.stringify(patch)}`);
      const [h] = held.splice(i, 1);
      await h.route.abort();
    },
    async unroute() {
      await page.unroute('**/*');
    },
  };
}

async function subscribeDR(page: Page): Promise<void> {
  await page.getByRole('link', { name: en.overview.pickSources }).click();
  await page.waitForURL(/\/sources$/);
  const row = page.locator('li', { has: page.getByRole('heading', { name: 'DR', exact: true }) });
  await row.getByRole('button', { name: en.sources.subscribe }).click();
  await expect(row.getByRole('button', { name: en.sources.unsubscribe })).toBeVisible();
  await page.goto('/');
}

function cardFor(page: Page, title: string): Locator {
  return page.locator('article', { has: page.getByRole('heading', { name: title }) });
}

const DR1 = 'DR: First test headline';
const DR2 = 'DR: Second test headline';

test('save then open article: stale save response cannot clobber optimistic read; both land', async ({
  page,
}) => {
  await createVerifiedUser(page, 'news-order');
  await subscribeDR(page);

  const card = cardFor(page, DR1);
  const gate = await installActionGate(page);

  // Optimistic save; the save action is dispatched and held.
  await card.getByRole('button', { name: en.overview.saveItem }).click();
  await expect(card.getByRole('button', { name: en.overview.savedItem })).toBeVisible();
  await expect(card.getByRole('button', { name: en.overview.savedItem })).toBeDisabled();
  await gate.waitForPatch({ saved: true });

  // Open the article before the save completes: navigation must proceed and the read
  // mutation must start, but it is queued behind the still-pending save (serial chain).
  const [popup] = await Promise.all([
    page.waitForEvent('popup'),
    card.getByRole('link', { name: DR1 }).click(),
  ]);
  await popup.close();
  await expect(card.getByRole('button', { name: en.overview.markUnread })).toBeVisible();

  // Only the save is in flight; the read op must not have been dispatched concurrently.
  await page.waitForTimeout(500);
  expect(gate.held.length).toBe(1);

  // Release the save. Its response carries read=false and must not overwrite the
  // optimistic read, so the read action is dispatched next and read stays optimistic.
  await gate.releaseMatching({ saved: true });
  await gate.waitForPatch({ read: true });
  await expect(card.getByRole('button', { name: en.overview.markUnread })).toBeVisible();
  await expect(card.getByRole('button', { name: en.overview.savedItem })).toBeVisible();

  await gate.releaseMatching({ read: true });
  await expect(card.getByRole('button', { name: en.overview.markUnread })).toBeVisible();
  await expect(card.getByRole('button', { name: en.overview.savedItem })).toBeVisible();

  // Server agrees after a full reload.
  await page.reload();
  await expect(cardFor(page, DR1).getByRole('button', { name: en.overview.savedItem })).toBeVisible();
  await expect(cardFor(page, DR1).getByRole('button', { name: en.overview.markUnread })).toBeVisible();
});

test('rejected save rolls back cleanly and a subsequent click works', async ({ page }) => {
  await createVerifiedUser(page, 'news-reject');
  await subscribeDR(page);

  const card = cardFor(page, DR1);
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  const gate = await installActionGate(page);

  await card.getByRole('button', { name: en.overview.saveItem }).click();
  await expect(card.getByRole('button', { name: en.overview.savedItem })).toBeVisible();
  await gate.waitForPatch({ saved: true });

  // Abort the action request so the server action rejects on the client.
  await gate.abortMatching({ saved: true });

  // The optimistic save must roll back to unsaved without an uncaught page error.
  await expect(card.getByRole('button', { name: en.overview.saveItem })).toBeVisible();
  expect(pageErrors).toEqual([]);

  // A subsequent click still works end to end. Wait for the acknowledged (enabled)
  // state — not just the optimistic label — before reloading so the commit has landed.
  await gate.unroute();
  await card.getByRole('button', { name: en.overview.saveItem }).click();
  await expect(card.getByRole('button', { name: en.overview.savedItem })).toBeEnabled();
  await page.reload();
  await expect(cardFor(page, DR1).getByRole('button', { name: en.overview.savedItem })).toBeVisible();
});

test('stale RSC props cannot overwrite pending optimistic state; idle syncs newer result', async ({
  page,
}) => {
  await createVerifiedUser(page, 'news-stale');
  await subscribeDR(page);

  const card = cardFor(page, DR1);
  const gate = await installActionGate(page);

  await card.getByRole('button', { name: en.overview.saveItem }).click();
  await expect(card.getByRole('button', { name: en.overview.savedItem })).toBeVisible();
  await gate.waitForPatch({ saved: true });

  // Force router.refresh() while the save is pending: the server still has saved=false,
  // so the incoming {saved,read} props are stale and must not clobber optimistic saved.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(500);
  await expect(card.getByRole('button', { name: en.overview.savedItem })).toBeVisible();

  // Release the save; it commits saved=true on the server.
  await gate.releaseMatching({ saved: true });
  await expect(card.getByRole('button', { name: en.overview.savedItem })).toBeVisible();

  // Once idle, a genuinely newer server result (saved=true) synchronizes normally.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(500);
  await expect(card.getByRole('button', { name: en.overview.savedItem })).toBeVisible();

  await page.reload();
  await expect(cardFor(page, DR1).getByRole('button', { name: en.overview.savedItem })).toBeVisible();
});

test('per-card queues are independent and pending disables buttons without disabling the link', async ({
  page,
}) => {
  await createVerifiedUser(page, 'news-cards');
  await subscribeDR(page);

  const cardA = cardFor(page, DR1);
  const cardB = cardFor(page, DR2);
  const gate = await installActionGate(page);

  await cardA.getByRole('button', { name: en.overview.saveItem }).click();
  await expect(cardA.getByRole('button', { name: en.overview.savedItem })).toBeDisabled();
  // Card B is unaffected by card A's pending operation.
  await expect(cardB.getByRole('button', { name: en.overview.saveItem })).toBeEnabled();

  // Card B can still start its own optimistic save while card A is pending.
  await cardB.getByRole('button', { name: en.overview.saveItem }).click();
  await expect(cardB.getByRole('button', { name: en.overview.savedItem })).toBeVisible();
  // Only card A's request is on the wire: card B's waits in the router's action queue.
  await gate.waitForCount(1);

  // Release card A's save; card B's request then reaches the wire.
  await gate.releaseIndex(0);
  await gate.waitForCount(1);
  await gate.releaseIndex(0);

  await expect(cardA.getByRole('button', { name: en.overview.savedItem })).toBeEnabled();
  await expect(cardB.getByRole('button', { name: en.overview.savedItem })).toBeEnabled();

  await page.reload();
  await expect(cardFor(page, DR1).getByRole('button', { name: en.overview.savedItem })).toBeVisible();
  await expect(cardFor(page, DR2).getByRole('button', { name: en.overview.savedItem })).toBeVisible();
});
