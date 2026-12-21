import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, type Page } from '@playwright/test';
const loadMessages = (locale: 'en' | 'da') =>
  JSON.parse(readFileSync(path.join(import.meta.dirname, '..', 'messages', `${locale}.json`), 'utf8'));

export const en = loadMessages('en');
export const da = loadMessages('da');

export const PASSWORD = 'password123';
const MAIL_DIR = process.env.MAIL_DIR ?? 'tmp/e2e-mail';

export type Mail = { to: string; subject: string; text: string; html: string };

export function latestMail(): Mail {
  const files = readdirSync(MAIL_DIR)
    .filter((name) => name.endsWith('.json') && !name.startsWith('.'))
    .sort();
  const file = files.at(-1);
  if (!file) throw new Error(`no mail in ${MAIL_DIR}`);
  return JSON.parse(readFileSync(path.join(MAIL_DIR, file), 'utf8')) as Mail;
}

export function urlFromMail(mail: Mail, pathFragment: string): string {
  const match = mail.text.match(new RegExp(`https?://\\S*${pathFragment}\\S*`));
  if (!match) throw new Error(`no url containing ${pathFragment} in mail: ${mail.text}`);
  return match[0].replace(/[).,;]+$/, '');
}

export function uniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`;
}

export async function signUp(
  page: Page,
  options: { email: string; name?: string; password?: string; locale?: 'en' | 'da' },
): Promise<void> {
  const locale = options.locale ?? 'en';
  const name = options.name ?? 'E2E User';
  const password = options.password ?? PASSWORD;
  await page.goto(locale === 'da' ? '/da/signup' : '/signup');
  await page.getByLabel(en.fields.name, { exact: true }).fill(name);
  await page.getByLabel(en.fields.email, { exact: true }).fill(options.email);
  await page.getByLabel(en.fields.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: en.auth.signup.submit, exact: true }).click();
  await page.waitForURL(/\/verify-email$/);
}

export async function verifyLatestEmail(page: Page): Promise<void> {
  const url = urlFromMail(latestMail(), '/api/auth/verify-email');
  await page.goto(url);
  await expect(page.getByRole('heading', { name: en.auth.verify.verified })).toBeVisible();
}

export async function signIn(page: Page, email: string, password = PASSWORD): Promise<void> {
  await page.goto('/login');
  await page.getByLabel(en.fields.email, { exact: true }).fill(email);
  await page.getByLabel(en.fields.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: en.auth.login.submit, exact: true }).click();
  await page.waitForURL((url) => new URL(url).pathname === '/');
}

export async function signOut(page: Page): Promise<void> {
  const button = page.getByRole('button', { name: en.nav.signOut, exact: true });
  if (!(await button.isVisible().catch(() => false))) {
    const trigger = page
      .locator(`header summary[aria-label="${en.nav.account}"], header summary[aria-label="${en.nav.menu}"]`)
      .filter({ visible: true })
      .first();
    await trigger.click();
  }
  await button.click();
  await page.waitForURL(/\/login$/);
}

/** Signs up, verifies by email and signs in. Returns the email. */
export async function createVerifiedUser(
  page: Page,
  prefix: string,
  options: { name?: string; password?: string; email?: string } = {},
): Promise<{ email: string; password: string }> {
  const email = options.email ?? uniqueEmail(prefix);
  const password = options.password ?? PASSWORD;
  await signUp(page, { email, name: options.name, password });
  await verifyLatestEmail(page);
  await signIn(page, email, password);
  return { email, password };
}
