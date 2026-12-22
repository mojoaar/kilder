/**
 * Captures the six README screenshots against a running demo instance.
 * Run with the same DATABASE_URL, APP_URL, MAIL_DIR, MEDIA_DIR and ADMIN_EMAIL
 * as the server (see AGENTS.md / README). Uses Playwright and sharp; writes
 * docs/screenshots/*.webp.
 */
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { eq, inArray } from 'drizzle-orm';
import { db, closeDb } from '../src/server/db';
import { items, sources, subscriptions, user } from '../src/server/db/schema';

const base = process.env.APP_URL ?? 'http://127.0.0.1:3199';
const mailDir = process.env.MAIL_DIR ?? 'tmp/e2e-mail';
const mediaDir = path.resolve(process.env.MEDIA_DIR ?? 'tmp/e2e-media');
const outDir = path.resolve('docs/screenshots');
const tmpDir = path.resolve('tmp/screenshots');
const en = JSON.parse(readFileSync('messages/en.json', 'utf8')) as {
  fields: Record<string, string>;
  auth: { signup: { submit: string }; login: { submit: string }; verify: { verified: string } };
  nav: Record<string, string>;
};

const DEMO_ITEMS = [
  { id: '11111111-1111-1111-1111-111111111111', source: 'dr', title: 'Harbour plan approved after long debate', teaser: 'The council backed the revised plan with a narrow majority after a four-hour session.', section: 'Indland', mins: 12, tags: ['denmark', 'news'], image: true },
  { id: '22222222-2222-2222-2222-222222222222', source: 'tv2', title: 'New rail timetable starts next month', teaser: 'More departures on the main lines and fewer stops on local routes.', section: 'Danmark', mins: 48, tags: ['denmark', 'transport'], image: true },
  { id: '33333333-3333-3333-3333-333333333333', source: 'reuters', title: 'Museum opens its archive to the public', teaser: 'Thousands of objects and documents are now searchable online.', section: 'World', mins: 120, tags: ['world', 'culture'], image: true },
  { id: '44444444-4444-4444-4444-444444444444', source: 'bbc', title: 'Researchers map this year’s mild winter', teaser: 'A new dataset shows how the season shifted across the region.', section: 'Science', mins: 180, tags: ['world', 'climate'], image: true },
  { id: '55555555-5555-5555-5555-555555555555', source: 'guardian', title: 'Coastal towns trial shared electric ferries', teaser: 'The pilot aims to cut emissions on short routes while keeping fares flat.', section: 'Environment', mins: 240, tags: ['world', 'climate'], image: true },
  { id: '66666666-6666-6666-6666-666666666666', source: 'dr', title: 'Schools extend outdoor lessons into autumn', teaser: 'Teachers report calmer mornings and more time spent on practical subjects.', section: 'Indland', mins: 300, tags: ['denmark', 'news'], image: false },
  { id: '77777777-7777-7777-7777-777777777777', source: 'tv2', title: 'Harbour swimming spot reopens after upgrade', teaser: 'New steps, showers and a lifeguard station are ready before the weekend.', section: 'Danmark', mins: 360, tags: ['denmark', 'news'], image: true },
];

async function main() {
  mkdirSync(outDir, { recursive: true });
  mkdirSync(tmpDir, { recursive: true });
  mkdirSync(mediaDir, { recursive: true });

  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: 'dark' });
  const page = await context.newPage();

  const shot = async (name: string) => {
    const png = path.join(tmpDir, `${name}.png`);
    await page.screenshot({ path: png, animations: 'disabled' });
    await sharp(png).webp({ quality: 85 }).toFile(path.join(outDir, `${name}.webp`));
    console.log(`captured ${name}`);
  };

  await page.goto(base);
  await page.waitForLoadState('domcontentloaded');
  await shot('landing');

  // Sign up the demo admin and verify via the file mail transport.
  await page.goto(`${base}/signup`);
  await page.getByLabel(en.fields.name, { exact: true }).fill('Demo User');
  await page.getByLabel(en.fields.email, { exact: true }).fill('admin@example.test');
  await page.getByLabel(en.fields.password, { exact: true }).fill('password123');
  await page.getByRole('button', { name: en.auth.signup.submit, exact: true }).click();
  await page.waitForURL(/\/verify-email$/);
  const mailFile = readdirSync(mailDir).filter((f) => f.endsWith('.json') && !f.startsWith('.')).sort().at(-1);
  if (!mailFile) throw new Error('no verification mail');
  const mail = JSON.parse(readFileSync(path.join(mailDir, mailFile), 'utf8')) as { text: string };
  const link = mail.text.match(/https?:\/\/\S*\/api\/auth\/verify-email\S*/)?.[0]?.replace(/[).,;]+$/, '');
  if (!link) throw new Error('no verification link');
  await page.goto(link);
  await page.goto(`${base}/login`);
  await page.getByLabel(en.fields.email, { exact: true }).fill('admin@example.test');
  await page.getByLabel(en.fields.password, { exact: true }).fill('password123');
  await page.getByRole('button', { name: en.auth.login.submit, exact: true }).click();
  await page.waitForURL((url) => new URL(url).pathname === '/');

  // Seed realistic items and subscriptions for the demo user.
  const [demoUser] = await db.select().from(user).where(eq(user.email, 'admin@example.test'));
  if (!demoUser) throw new Error('demo user missing');
  const rows = await db.select().from(sources).where(inArray(sources.key, ['dr', 'tv2', 'reuters', 'bbc', 'guardian']));
  const byKey = new Map(rows.map((s) => [s.key, s]));
  const mediaFiles = readdirSync('data/media').filter((f) => f.endsWith('.webp'));
  rmSync(mediaDir, { recursive: true, force: true });
  mkdirSync(mediaDir, { recursive: true });
  const now = Date.now();
  let imageIndex = 0;
  for (const demo of DEMO_ITEMS) {
    const source = byKey.get(demo.source);
    if (!source) continue;
    let imageKey: string | null = null;
    if (demo.image && mediaFiles.length > 0) {
      imageKey = `${demo.id}.webp`;
      copyFileSync(path.join('data/media', mediaFiles[imageIndex++ % mediaFiles.length]!), path.join(mediaDir, imageKey));
    }
    const when = new Date(now - demo.mins * 60_000);
    await db.insert(items).values({
      id: demo.id,
      sourceId: source.id,
      title: demo.title,
      url: `https://example.com/${demo.source}/${demo.id}`,
      canonicalUrl: `https://example.com/${demo.source}/${demo.id}`,
      section: demo.section,
      publishedAt: when,
      teaser: demo.teaser,
      imageKey,
      firstSeenAt: when,
    });
  }
  for (const key of ['dr', 'tv2', 'reuters', 'bbc', 'guardian']) {
    const source = byKey.get(key);
    if (!source) continue;
    await db.insert(subscriptions).values({
      userId: demoUser.id,
      sourceId: source.id,
      displayMode: 'teaser',
      tags: key === 'dr' || key === 'tv2' ? ['denmark', 'news'] : ['world', 'news'],
    });
  }
  await closeDb();

  // Re-sign-in state is already active in the browser context.
  await page.goto(base);
  await page.waitForLoadState('domcontentloaded');
  await shot('overview');

  await page.goto(`${base}/?q=harbour&sort=relevance`);
  await page.waitForLoadState('domcontentloaded');
  await shot('search');

  await page.goto(`${base}/sources?subscribed=1`);
  await page.waitForLoadState('domcontentloaded');
  await shot('sources');

  await page.goto(`${base}/settings#tokens`);
  await page.waitForLoadState('domcontentloaded');
  await page.evaluate(() => document.querySelector('#tokens')?.scrollIntoView());
  await shot('settings');

  await page.goto(`${base}/admin`);
  await page.waitForLoadState('domcontentloaded');
  await shot('admin');

  await browser.close();
}

await main();
