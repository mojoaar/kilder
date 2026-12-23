import { expect, test, type Page } from '@playwright/test';
import { en } from './helpers';

const snow = (page: Page) => page.locator('canvas[data-seasonal-effect="snow"]');
const fireworks = (page: Page) => page.locator('canvas[data-seasonal-effect="fireworks"]');
const anySeasonal = (page: Page) => page.locator('canvas[data-seasonal-effect]');

const turnOff = (page: Page) => page.getByRole('button', { name: en.seasonal.turnOff });
const turnOn = (page: Page) => page.getByRole('button', { name: en.seasonal.turnOn });

/** True when the seasonal canvas has at least one drawn (non-transparent) pixel. */
function canvasHasPaint(page: Page, selector: string) {
  return page.evaluate((sel) => {
    const c = document.querySelector(sel) as HTMLCanvasElement | null;
    if (!c) return false;
    const ctx = c.getContext('2d');
    if (!ctx) return false;
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] !== 0) return true;
    return false;
  }, selector);
}

test('seasonal phases transition snow -> fireworks -> none at injected midnights', async ({ page }) => {
  // 10s before the Dec 31 local midnight, so the page loads as snow.
  await page.clock.install({ time: new Date(2026, 11, 30, 23, 59, 50) });
  await page.goto('/');

  await expect(snow(page)).toBeAttached();
  await expect(turnOff(page)).toHaveAttribute('aria-pressed', 'true');

  // Cross into Dec 31: fireworks, toggle still present.
  await page.clock.fastForward(15_000);
  await expect(fireworks(page)).toBeAttached();
  await expect(turnOff(page)).toBeAttached();

  // Cross into Jan 1: no seasonal effect and no toggle.
  await page.clock.fastForward(25 * 3600 * 1000);
  await expect(anySeasonal(page)).toHaveCount(0);
  await expect(turnOff(page)).toHaveCount(0);
  await expect(turnOn(page)).toHaveCount(0);
});

test('no seasonal effect or toggle outside December', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 15, 12, 0, 0) });
  await page.goto('/');
  await expect(anySeasonal(page)).toHaveCount(0);
  await expect(turnOn(page)).toHaveCount(0);
  await expect(turnOff(page)).toHaveCount(0);
});

test('normal motion draws animation frames', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 20, 12, 0, 0) });
  await page.goto('/');
  await expect(snow(page)).toBeAttached();
  await page.clock.runFor(1000);
  expect(await canvasHasPaint(page, 'canvas[data-seasonal-effect="snow"]')).toBe(true);
});

test('reduced motion schedules no animation frames', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install({ time: new Date(2026, 11, 20, 12, 0, 0) });
  // Count every requestAnimationFrame the app schedules after the fake clock
  // has been installed, so the seasonal loop is included.
  await page.addInitScript(() => {
    const w = window as unknown as { __rafCount: number; requestAnimationFrame: typeof requestAnimationFrame };
    w.__rafCount = 0;
    const orig = w.requestAnimationFrame.bind(window);
    w.requestAnimationFrame = (cb) => {
      w.__rafCount += 1;
      return orig(cb);
    };
  });
  await page.goto('/');
  await expect(snow(page)).toBeAttached();

  await page.clock.runFor(2000);

  // No animation frame ever drew, and the seasonal loop scheduled none.
  expect(await canvasHasPaint(page, 'canvas[data-seasonal-effect="snow"]')).toBe(false);
  const rafCount = await page.evaluate(() => (window as unknown as { __rafCount: number }).__rafCount);
  expect(rafCount).toBe(0);
});

test('storage-denied context retains opt-out and notifies both subscribers', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => {
      throw new Error('storage denied');
    };
    Storage.prototype.setItem = () => {
      throw new Error('storage denied');
    };
  });
  await page.clock.install({ time: new Date(2026, 11, 15, 12, 0, 0) });
  await page.goto('/');

  await expect(snow(page)).toBeAttached();
  await expect(turnOff(page)).toHaveAttribute('aria-pressed', 'true');

  // Opt out: memory retains false even though storage throws.
  await turnOff(page).click();
  await expect(anySeasonal(page)).toHaveCount(0); // canvas (2nd subscriber) unmounts
  await expect(turnOn(page)).toHaveAttribute('aria-pressed', 'false');

  // Re-enable works from memory too.
  await turnOn(page).click();
  await expect(snow(page)).toBeAttached();
});
