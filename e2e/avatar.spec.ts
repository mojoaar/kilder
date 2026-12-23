import { expect, test, type Route } from '@playwright/test';
import sharp from 'sharp';
import { createVerifiedUser, en } from './helpers';

/** Deterministic 32-bit PRNG so the noise image is identical across runs. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Incompressible RGB noise encoded as a valid PNG whose raw size lands between 1 and 5 MiB. */
async function noisePng(width: number, height: number): Promise<Buffer> {
  const rand = mulberry32(0x1337);
  const raw = Buffer.alloc(width * height * 3);
  for (let i = 0; i < raw.length; i++) raw[i] = Math.floor(rand() * 256);
  return sharp(raw, { raw: { width, height, channels: 3 } }).png().toBuffer();
}

test('uploads an avatar above 1 MiB and shows it', async ({ page }) => {
  await createVerifiedUser(page, 'avatar-valid');
  await page.goto('/settings');
  const section = page.locator('#profile');
  const input = section.locator('input[name="avatar"]');

  const png = await noisePng(700, 700);
  expect(png.byteLength).toBeGreaterThan(1024 * 1024);
  expect(png.byteLength).toBeLessThan(5 * 1024 * 1024);

  await input.setInputFiles({ name: 'avatar.png', mimeType: 'image/png', buffer: png });
  const response = page.waitForResponse((r) => r.request().method() === 'POST' && !r.url().includes('/api/auth'));
  await section.getByRole('button', { name: en.settings.profile.upload }).click();
  expect((await response).status()).toBe(200);

  await expect(section.getByText(en.settings.profile.avatarSaved)).toBeVisible();
  await expect(section.locator('img[src^="/api/avatar/"]')).toBeVisible();
});

test('rejects an oversized avatar above 6 MB and keeps serving', async ({ page }) => {
  await createVerifiedUser(page, 'avatar-oversized');
  await page.goto('/settings');
  const section = page.locator('#profile');
  const input = section.locator('input[name="avatar"]');

  // 7 MiB raw -> the multipart body exceeds the server-action body-size limit.
  const big = Buffer.alloc(7 * 1024 * 1024, 0x5a);
  await input.setInputFiles({ name: 'oversized.bin', mimeType: 'application/octet-stream', buffer: big });

  const response = page.waitForResponse((r) => r.request().method() === 'POST' && !r.url().includes('/api/auth'));
  await section.getByRole('button', { name: en.settings.profile.upload }).click();
  const resp = await response;
  // Next rejects the body before the action runs: a controlled error response (413 or the 500
  // it currently emits for fetch actions), never a 200 and never a crashed connection.
  console.log('oversized upload HTTP status:', resp.status());
  expect(resp.status()).toBeGreaterThanOrEqual(400);
  await expect(section.getByText(en.settings.profile.avatarSaved)).toBeHidden();
  await expect(section.getByText(en.settings.profile.avatarError)).toBeVisible();
  await expect(section.getByRole('button', { name: en.settings.profile.upload })).toBeEnabled();

  // The server must still serve the next request.
  await page.goto('/settings');
  await expect(page.locator('#profile input[name="avatar"]')).toBeVisible();
});

test('rejects a failed avatar removal and keeps the current avatar', async ({ page }) => {
  await createVerifiedUser(page, 'avatar-remove-fail');
  await page.goto('/settings');
  const section = page.locator('#profile');
  const input = section.locator('input[name="avatar"]');

  const png = await noisePng(32, 32);
  await input.setInputFiles({ name: 'avatar.png', mimeType: 'image/png', buffer: png });
  const uploadResponse = page.waitForResponse(
    (r) => r.request().method() === 'POST' && !r.url().includes('/api/auth'),
  );
  await section.getByRole('button', { name: en.settings.profile.upload }).click();
  expect((await uploadResponse).status()).toBe(200);
  await expect(section.getByText(en.settings.profile.avatarSaved)).toBeVisible();
  const avatar = section.locator('img[src^="/api/avatar/"]');
  await expect(avatar).toBeVisible();

  const routePattern = '**/settings';
  const abortAction = (route: Route) =>
    route.request().method() === 'POST' ? route.abort('failed') : route.continue();
  await page.route(routePattern, abortAction);
  try {
    const removeButton = section.getByRole('button', { name: en.settings.profile.remove });
    await removeButton.click();
    await expect(section.getByText(en.settings.profile.avatarError)).toBeVisible();
    await expect(avatar).toBeVisible();
    await expect(section.getByRole('button', { name: en.settings.profile.upload })).toBeEnabled();
    await expect(removeButton).toBeEnabled();
  } finally {
    await page.unroute(routePattern, abortAction);
  }
});
