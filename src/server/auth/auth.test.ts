import { rmSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { closeDb, db } from '@/server/db';
import { user } from '@/server/db/auth-schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import { latestMail, mailUrl } from '@/test/mail';
import { updateSettings } from '@/server/settings/service';
import { getAuth } from './auth';
import { getSessionForHeaders } from './session';
import { resetEnv } from '@/server/env';

const APP = 'http://localhost:3000';
const MAIL_DIR = path.resolve(process.env.MAIL_DIR ?? 'tmp/test-mail');

function call(pathname: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set('origin', APP);
  if (init.body) headers.set('content-type', 'application/json');
  return getAuth().handler(new Request(new URL(pathname, APP), { ...init, headers }));
}

async function signUp(email: string, extra: Record<string, unknown> = {}, headers: HeadersInit = {}) {
  return call('/api/auth/sign-up/email', {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: 'Test User', email, password: 'password123', ...extra }),
  });
}

async function signIn(email: string, password = 'password123') {
  return call('/api/auth/sign-in/email', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

async function verifyLatest() {
  const mail = latestMail(MAIL_DIR);
  const url = new URL(mailUrl(mail, '/api/auth/verify-email'));
  return call(url.pathname + url.search);
}

function cookieFrom(response: Response): string {
  const set = response.headers.getSetCookie();
  return set.map((c) => c.split(';')[0]).join('; ');
}

describe('auth', () => {
  beforeAll(async () => {
    await runMigrations();
  });
  beforeEach(async () => {
    await resetDb();
    rmSync(MAIL_DIR, { recursive: true, force: true });
  });
  afterAll(async () => {
    await closeDb();
  });

  it('signs up, verifies email and then signs in', async () => {
    const signup = await signUp('a@example.test', { locale: 'da' });
    expect(signup.status).toBe(200);

    const mail = latestMail(MAIL_DIR);
    expect(mail.subject).toMatch(/bekræft/i);
    const [row] = await db.select().from(user).where(eq(user.email, 'a@example.test'));
    expect(row.locale).toBe('da');
    expect(row.emailVerified).toBe(false);
    expect(row.role).toBe('user');

    const before = await signIn('a@example.test');
    expect(before.status).toBe(403);

    const verified = await verifyLatest();
    expect([200, 302]).toContain(verified.status);
    const [after] = await db.select().from(user).where(eq(user.email, 'a@example.test'));
    expect(after.emailVerified).toBe(true);

    const signin = await signIn('a@example.test');
    expect(signin.status).toBe(200);
    const me = await call('/api/auth/get-session', { headers: { cookie: cookieFrom(signin) } });
    const body = (await me.json()) as { user: { email: string } };
    expect(body.user.email).toBe('a@example.test');
  });

  it('returns a session bearer token on sign-in without an Origin header', async () => {
    await signUp('native@example.test');
    const signInWithoutOrigin = () =>
      getAuth().handler(
        new Request(new URL('/api/auth/sign-in/email', APP), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email: 'native@example.test', password: 'password123' }),
        }),
      );

    const unverified = await signInWithoutOrigin();
    expect(unverified.status).toBe(403);

    await verifyLatest();
    const signin = await signInWithoutOrigin();
    expect(signin.status).toBe(200);
    expect(signin.headers.get('set-auth-token')).toBeTruthy();
  });

  it('promotes the ADMIN_EMAIL account to admin', async () => {
    await signUp('admin@example.test');
    await verifyLatest();
    const [row] = await db.select().from(user).where(eq(user.email, 'admin@example.test'));
    expect(row.role).toBe('admin');
  });

  it('blocks direct Better Auth admin role changes so the last admin cannot be demoted', async () => {
    await signUp('admin@example.test');
    await verifyLatest();
    const signin = await signIn('admin@example.test');
    const cookie = cookieFrom(signin);
    const [adminRow] = await db.select().from(user).where(eq(user.email, 'admin@example.test'));
    const res = await call('/api/auth/admin/set-role', {
      method: 'POST',
      headers: { cookie },
      body: JSON.stringify({ userId: adminRow!.id, role: 'user' }),
    });
    expect(res.status).toBe(403);
    const [after] = await db.select().from(user).where(eq(user.id, adminRow!.id));
    expect(after!.role).toBe('admin');
  });

  it('rejects an existing session after the user is banned', async () => {
    await signUp('banned@example.test');
    await verifyLatest();
    const signin = await signIn('banned@example.test');
    const cookie = cookieFrom(signin);
    const before = await getSessionForHeaders(new Headers({ cookie }));
    expect(before?.user.email).toBe('banned@example.test');
    await db.update(user).set({ banned: true }).where(eq(user.email, 'banned@example.test'));
    const after = await getSessionForHeaders(new Headers({ cookie }));
    expect(after).toBeNull();
  });

  it('rate limits repeated failed sign-in attempts against the shared direct bucket', async () => {
    const previous = process.env.AUTH_RATE_LIMIT;
    process.env.AUTH_RATE_LIMIT = 'true';
    try {
      const attempt = (n: number) =>
        getAuth().handler(
          new Request(new URL('/api/auth/sign-in/email', APP), {
            method: 'POST',
            headers: {
              origin: APP,
              'content-type': 'application/json',
              // A spoofing attacker rotates both the forwarded header and the
              // private header; with no trusted proxies both collapse to "direct".
              'x-forwarded-for': `198.51.100.${(n % 5) + 1}`,
              'x-kilder-client-ip': `203.0.113.${(n % 5) + 1}`,
            },
            body: JSON.stringify({ email: 'nobody@example.test', password: 'wrongpassword' }),
          }),
        );
      for (let n = 0; n < 20; n++) {
        const res = await attempt(n);
        expect(res.status).toBe(401);
      }
      const limited = await attempt(99);
      expect(limited.status).toBe(429);
    } finally {
      if (previous === undefined) delete process.env.AUTH_RATE_LIMIT;
      else process.env.AUTH_RATE_LIMIT = previous;
    }
  });

  it('distinguishes clients behind a configured trusted proxy', async () => {
    const previous = process.env.AUTH_RATE_LIMIT;
    const previousProxies = process.env.TRUSTED_PROXY_IPS;
    process.env.AUTH_RATE_LIMIT = 'true';
    process.env.TRUSTED_PROXY_IPS = '10.0.0.0/8';
    resetEnv();
    try {
      const attempt = (ip: string) =>
        getAuth().handler(
          new Request(new URL('/api/auth/sign-in/email', APP), {
            method: 'POST',
            headers: {
              origin: APP,
              'content-type': 'application/json',
              'x-forwarded-for': `${ip}, 10.0.0.1`,
            },
            body: JSON.stringify({ email: 'nobody@example.test', password: 'wrongpassword' }),
          }),
        );
      for (let n = 0; n < 20; n++) {
        expect((await attempt('198.51.100.7')).status).toBe(401);
      }
      expect((await attempt('198.51.100.7')).status).toBe(429);
      // A different client behind the same proxy has its own bucket.
      expect((await attempt('198.51.100.8')).status).toBe(401);
    } finally {
      if (previous === undefined) delete process.env.AUTH_RATE_LIMIT;
      else process.env.AUTH_RATE_LIMIT = previous;
      if (previousProxies === undefined) delete process.env.TRUSTED_PROXY_IPS;
      else process.env.TRUSTED_PROXY_IPS = previousProxies;
      resetEnv();
    }
  });

  it('rate limits every protected auth path', async () => {
    const previous = process.env.AUTH_RATE_LIMIT;
    process.env.AUTH_RATE_LIMIT = 'true';
    // The paths guarded by the custom before-hook limiter, each with a fresh
    // spoofed IP so every path starts from its own empty bucket.
    const paths = [
      '/api/auth/sign-up/email',
      '/api/auth/sign-in/email',
      '/api/auth/send-verification-email',
      '/api/auth/request-password-reset',
      '/api/auth/reset-password',
      '/api/auth/change-email',
      '/api/auth/two-factor/verify-totp',
      '/api/auth/two-factor/verify-backup-code',
    ];
    try {
      for (const [i, path] of paths.entries()) {
        const ip = `203.0.113.${i + 10}`;
        const hit = () =>
          getAuth().handler(
            new Request(new URL(path, APP), {
              method: 'POST',
              headers: { origin: APP, 'content-type': 'application/json', 'x-forwarded-for': ip },
              body: JSON.stringify({ email: 'nobody@example.test', password: 'wrongpassword' }),
            }),
          );
        let limited = false;
        for (let n = 0; n < 25 && !limited; n++) {
          const res = await hit();
          if (res.status === 429) limited = true;
        }
        expect(limited, `${path} should be rate limited`).toBe(true);
      }
    } finally {
      if (previous === undefined) delete process.env.AUTH_RATE_LIMIT;
      else process.env.AUTH_RATE_LIMIT = previous;
    }
  });

  it('rejects signup when registration is closed', async () => {
    await updateSettings({ registrationOpen: false });
    const res = await signUp('closed@example.test');
    expect(res.status).toBe(403);
    const rows = await db.select().from(user).where(eq(user.email, 'closed@example.test'));
    expect(rows).toHaveLength(0);
  });

  describe('turnstile on signup', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    const enable = () =>
      updateSettings({
        turnstileEnabled: true,
        turnstileSiteKey: 'site-key',
        turnstileSecretKey: 'secret-key',
      });

    const captchaHeaders = { 'x-captcha-response': 'token-value' };

    it('requires a captcha token when enabled and rejects before creating a user or mail', async () => {
      await enable();
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);

      const res = await signUp('captcha-missing@example.test');
      expect(res.status).toBe(403);
      expect(fetchMock).not.toHaveBeenCalled();
      const rows = await db.select().from(user).where(eq(user.email, 'captcha-missing@example.test'));
      expect(rows).toHaveLength(0);
      expect(() => latestMail(MAIL_DIR)).toThrow();
    });

    it('rejects signup when Cloudflare rejects the token', async () => {
      await enable();
      const fetchMock = vi.fn(async () => new Response(JSON.stringify({ success: false }), { status: 200 }));
      vi.stubGlobal('fetch', fetchMock);

      const res = await signUp('captcha-bad@example.test', {}, captchaHeaders);
      expect(res.status).toBe(403);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const rows = await db.select().from(user).where(eq(user.email, 'captcha-bad@example.test'));
      expect(rows).toHaveLength(0);
      expect(() => latestMail(MAIL_DIR)).toThrow();
    });

    it('accepts signup with a valid token', async () => {
      await enable();
      const fetchMock = vi.fn(async () => new Response(JSON.stringify({ success: true }), { status: 200 }));
      vi.stubGlobal('fetch', fetchMock);

      const res = await signUp('captcha-good@example.test', {}, captchaHeaders);
      expect(res.status).toBe(200);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [row] = await db.select().from(user).where(eq(user.email, 'captcha-good@example.test'));
      expect(row.emailVerified).toBe(false);
      expect(latestMail(MAIL_DIR).to).toBe('captcha-good@example.test');
    });

    it('fails closed when Cloudflare verification throws', async () => {
      await enable();
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => {
          throw new Error('network down');
        }),
      );

      const res = await signUp('captcha-error@example.test', {}, captchaHeaders);
      expect(res.status).toBe(403);
      const rows = await db.select().from(user).where(eq(user.email, 'captcha-error@example.test'));
      expect(rows).toHaveLength(0);
      expect(() => latestMail(MAIL_DIR)).toThrow();
    });

    it('fails closed when enabled with missing keys', async () => {
      await updateSettings({ turnstileEnabled: true, turnstileSiteKey: '', turnstileSecretKey: '' });
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);

      const res = await signUp('captcha-nokeys@example.test', {}, captchaHeaders);
      expect(res.status).toBe(403);
      expect(fetchMock).not.toHaveBeenCalled();
      const rows = await db.select().from(user).where(eq(user.email, 'captcha-nokeys@example.test'));
      expect(rows).toHaveLength(0);
    });
  });

  it('resends a verification email for unverified accounts only', async () => {
    await signUp('resend@example.test');
    rmSync(MAIL_DIR, { recursive: true, force: true });
    const res = await call('/api/auth/send-verification-email', {
      method: 'POST',
      body: JSON.stringify({ email: 'resend@example.test', callbackURL: `${APP}/verify-email?verified=1` }),
    });
    expect(res.status).toBe(200);
    const mail = latestMail(MAIL_DIR);
    expect(mailUrl(mail, '/api/auth/verify-email')).toContain('/api/auth/verify-email');

    rmSync(MAIL_DIR, { recursive: true, force: true });
    const unknown = await call('/api/auth/send-verification-email', {
      method: 'POST',
      body: JSON.stringify({ email: 'nobody@example.test' }),
    });
    expect(unknown.status).toBe(200);
    expect(() => latestMail(MAIL_DIR)).toThrow();
  });

  it('resets a password through the emailed link', async () => {
    await signUp('reset@example.test');
    await verifyLatest();

    const req = await call('/api/auth/request-password-reset', {
      method: 'POST',
      body: JSON.stringify({ email: 'reset@example.test', redirectTo: `${APP}/reset-password` }),
    });
    expect(req.status).toBe(200);
    const mail = latestMail(MAIL_DIR);
    const resetUrl = new URL(mailUrl(mail, '/api/auth/reset-password'));
    const token = resetUrl.pathname.split('/').pop();
    expect(token).toBeTruthy();

    const reset = await call('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ newPassword: 'newpassword123', token }),
    });
    expect(reset.status).toBe(200);
    expect((await signIn('reset@example.test', 'password123')).status).toBe(401);
    expect((await signIn('reset@example.test', 'newpassword123')).status).toBe(200);
  });

  it('revokes every existing session when the password is reset', async () => {
    await signUp('reset-sessions@example.test');
    await verifyLatest();

    const first = await signIn('reset-sessions@example.test');
    const second = await signIn('reset-sessions@example.test');
    const cookie1 = cookieFrom(first);
    const cookie2 = cookieFrom(second);

    expect((await getSessionForHeaders(new Headers({ cookie: cookie1 })))?.user.email).toBe(
      'reset-sessions@example.test',
    );
    expect((await getSessionForHeaders(new Headers({ cookie: cookie2 })))?.user.email).toBe(
      'reset-sessions@example.test',
    );

    const req = await call('/api/auth/request-password-reset', {
      method: 'POST',
      body: JSON.stringify({ email: 'reset-sessions@example.test', redirectTo: `${APP}/reset-password` }),
    });
    expect(req.status).toBe(200);
    const mail = latestMail(MAIL_DIR);
    const resetUrl = new URL(mailUrl(mail, '/api/auth/reset-password'));
    const token = resetUrl.pathname.split('/').pop();
    expect(token).toBeTruthy();

    const reset = await call('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ newPassword: 'newpassword123', token }),
    });
    expect(reset.status).toBe(200);

    expect(await getSessionForHeaders(new Headers({ cookie: cookie1 }))).toBeNull();
    expect(await getSessionForHeaders(new Headers({ cookie: cookie2 }))).toBeNull();
    expect((await signIn('reset-sessions@example.test', 'password123')).status).toBe(401);
    expect((await signIn('reset-sessions@example.test', 'newpassword123')).status).toBe(200);
  });

  it('rejects theme/width/columns and invalid locale on /api/auth/update-user while allowing name and valid locale', async () => {
    await signUp('prefs@example.test');
    await verifyLatest();
    const signin = await signIn('prefs@example.test');
    const cookie = cookieFrom(signin);

    const blockedRes = await call('/api/auth/update-user', {
      method: 'POST',
      headers: { cookie },
      body: JSON.stringify({ name: 'Blocked', theme: 'evil-payload', width: '99999px', columns: '99' }),
    });
    expect(blockedRes.status).toBe(400);

    const okRes = await call('/api/auth/update-user', {
      method: 'POST',
      headers: { cookie },
      body: JSON.stringify({ name: 'Safe Name', locale: 'da' }),
    });
    expect(okRes.status).toBe(200);
    const [after] = await db.select().from(user).where(eq(user.email, 'prefs@example.test'));
    expect(after!.name).toBe('Safe Name');
    expect(after!.locale).toBe('da');
    expect(after!.theme).toBe('fjord');
    expect(after!.width).toBeNull();
    expect(after!.columns).toBe('1');

    const badLocale = await call('/api/auth/update-user', {
      method: 'POST',
      headers: { cookie },
      body: JSON.stringify({ locale: 'xx-invalid' }),
    });
    expect(badLocale.status).toBeGreaterThanOrEqual(400);
  });
});
