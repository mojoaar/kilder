import { existsSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { getAuth } from './auth';
import { closeDb, db } from '../db';
import { user } from '../db/schema';
import { runMigrations } from '../db/migrate';
import { resetDb } from '@/test/db';
import { latestMail } from '@/test/mail';

const mailDir = path.resolve(process.env.MAIL_DIR ?? 'tmp/test-mail');

async function createSignedInUser(email: string, password = 'correct horse battery') {
  const auth = getAuth();
  await auth.api.signUpEmail({ body: { name: 'Tester', email, password } });
  await db.update(user).set({ emailVerified: true }).where(eq(user.email, email));
  const res = await auth.handler(
    new Request('http://localhost:3000/api/auth/sign-in/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    }),
  );
  expect(res.status).toBe(200);
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
  const [row] = await db.select().from(user).where(eq(user.email, email));
  return { id: row!.id, cookie };
}

function latestVerifyUrl(): string {
  const mail = latestMail(mailDir);
  const match = mail.text.match(/http:\/\/localhost:3000\/api\/auth\/[^\s]+/);
  if (!match) throw new Error(`No verify URL in mail: ${mail.text}`);
  return match[0];
}

function mailCount(): number {
  if (!existsSync(mailDir)) return 0;
  return readdirSync(mailDir).filter((f) => f.endsWith('.json')).length;
}

describe('self-service changeEmail', () => {
  beforeEach(async () => {
    process.env.AUTH_RATE_LIMIT = 'false';
    rmSync(mailDir, { recursive: true, force: true });
    await runMigrations();
    await resetDb();
  });

  afterAll(async () => {
    rmSync(mailDir, { recursive: true, force: true });
    await closeDb();
  });

  it('sends verification mail and only updates user.email once confirmed, rejecting case-insensitive duplicates', async () => {
    const auth = getAuth();
    const u1 = await createSignedInUser('first@example.test');
    await createSignedInUser('taken@example.test');

    // Unauthenticated callers must get 401 (never 422 email enumeration oracle)
    const unauthRes = await auth.handler(
      new Request('http://localhost:3000/api/auth/change-email', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ newEmail: 'TAKEN@example.test' }),
      }),
    );
    expect(unauthRes.status).toBe(401);

    // Case-insensitive duplicate rejected before changing or sending mail
    const dupRes = await auth.handler(
      new Request('http://localhost:3000/api/auth/change-email', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: u1.cookie },
        body: JSON.stringify({ newEmail: 'TAKEN@example.test' }),
      }),
    );
    expect(dupRes.status).toBeGreaterThanOrEqual(400);

    const filesBefore = mailCount();
    const changeRes = await auth.handler(
      new Request('http://localhost:3000/api/auth/change-email', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: u1.cookie },
        body: JSON.stringify({ newEmail: 'updated@example.test', callbackURL: '/settings' }),
      }),
    );
    expect(changeRes.status).toBe(200);
    expect(mailCount()).toBeGreaterThan(filesBefore);

    // Email remains unchanged until verified
    const [pending] = await db.select().from(user).where(eq(user.id, u1.id));
    expect(pending!.email).toBe('first@example.test');

    // Following verification link updates email
    const verifyUrl = latestVerifyUrl();
    const verifyRes = await auth.handler(
      new Request(verifyUrl, { headers: { cookie: u1.cookie }, redirect: 'manual' }),
    );
    expect([200, 302]).toContain(verifyRes.status);

    const [afterFirst] = await db.select().from(user).where(eq(user.id, u1.id));
    if (afterFirst!.email !== 'updated@example.test') {
      const secondUrl = latestVerifyUrl();
      const secondRes = await auth.handler(
        new Request(secondUrl, { headers: { cookie: u1.cookie }, redirect: 'manual' }),
      );
      expect([200, 302]).toContain(secondRes.status);
    }

    const [updated] = await db.select().from(user).where(eq(user.id, u1.id));
    expect(updated!.email).toBe('updated@example.test');
    expect(updated!.emailVerified).toBe(true);
  });
});
