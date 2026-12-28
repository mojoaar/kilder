import { betterAuth } from 'better-auth';
import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { APIError, createAuthMiddleware, getSessionFromCtx } from 'better-auth/api';
import { admin, bearer, twoFactor } from 'better-auth/plugins';
import { nextCookies } from 'better-auth/next-js';
import { and, eq, ne, sql } from 'drizzle-orm';
import { db } from '../db';
import * as authSchema from '../db/auth-schema';
import { user as userTable } from '../db/auth-schema';
import { getEnv } from '../env';
import { getSettings } from '../settings/service';
import { z } from 'zod';
import { routing, toLocale } from '../../i18n/routing';
import { sendEmail } from '../email/send';
import { renderResetEmail, renderVerificationEmail } from '../email/templates';
import { checkRateLimit, LIMITS } from '../api/rate-limit';
import { clientIp } from '../api/client-ip';
import { verifyTurnstile } from './turnstile';
import { TURNSTILE_ERROR_MESSAGE } from '../../lib/turnstile';

const AUTH_LIMITED_PATHS = new Set([
  '/sign-in/email',
  '/send-verification-email',
  '/request-password-reset',
  '/reset-password',
  '/change-email',
  '/two-factor/verify-totp',
  '/two-factor/verify-backup-code',
]);

function createAuth() {
  const env = getEnv();
  return betterAuth({
    baseURL: env.APP_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.APP_URL],
    rateLimit: { enabled: env.NODE_ENV === 'production' && process.env.AUTH_RATE_LIMIT !== 'false' },
    advanced: {
      ipAddress: {
        // Only the sanitized header set by withClientIp is trusted for IP
        // tracking; forwarded headers remain spoofable to clients.
        ipAddressHeaders: ['x-kilder-client-ip'],
      },
    },
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema: {
        user: authSchema.user,
        session: authSchema.session,
        account: authSchema.account,
        verification: authSchema.verification,
        twoFactor: authSchema.twoFactor,
      },
    }),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 8,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        const mail = await renderResetEmail(toLocale((user as { locale?: string }).locale), url);
        await sendEmail({ to: user.email, ...mail });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }) => {
        const mail = await renderVerificationEmail(toLocale((user as { locale?: string }).locale), url);
        await sendEmail({ to: user.email, ...mail });
      },
    },
    user: {
      changeEmail: {
        enabled: true,
      },
      additionalFields: {
        locale: {
          type: 'string',
          required: false,
          defaultValue: 'en',
          input: true,
          validator: { input: z.enum(routing.locales) },
        },
        theme: { type: 'string', required: false, defaultValue: 'fjord', input: false },
        themeMode: { type: 'string', required: false, defaultValue: 'system', input: false },
        columns: { type: 'string', required: false, defaultValue: '1', input: false },
        width: { type: 'string', required: false, input: false },
        pushQuietStart: { type: 'number', required: false, input: false },
        pushQuietEnd: { type: 'number', required: false, input: false },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // Role changes go through setUserRoleByAdmin so the last-admin rule always applies.
        if (ctx.path.startsWith('/admin/')) {
          throw new APIError('FORBIDDEN', { message: 'Role changes go through the admin dashboard' });
        }
        if (process.env.AUTH_RATE_LIMIT !== 'false') {
          const ip = clientIp(ctx.headers, getEnv().TRUSTED_PROXY_IPS);
          if (ctx.path === '/sign-up/email') {
            const limit = await checkRateLimit(`auth:${ip}:signup`, LIMITS.signup);
            if (!limit.allowed) throw new APIError('TOO_MANY_REQUESTS', { message: 'Too many attempts, try again later' });
          } else if (AUTH_LIMITED_PATHS.has(ctx.path)) {
            const limit = await checkRateLimit(`auth:${ip}:attempt`, LIMITS.auth);
            if (!limit.allowed) throw new APIError('TOO_MANY_REQUESTS', { message: 'Too many attempts, try again later' });
          }
        }
        if (ctx.path === '/sign-up/email') {
          const settings = await getSettings();
          if (!settings.registrationOpen) {
            throw new APIError('FORBIDDEN', { message: 'Registration is closed' });
          }
          if (settings.turnstileEnabled) {
            const token = ctx.headers?.get('x-captcha-response')?.trim() ?? '';
            const ip = clientIp(ctx.headers, getEnv().TRUSTED_PROXY_IPS);
            const remoteIp = ip !== 'direct' && ip !== 'unknown' ? ip : undefined;
            const verified =
              Boolean(settings.turnstileSiteKey && settings.turnstileSecretKey && token) &&
              (await verifyTurnstile({
                secret: settings.turnstileSecretKey,
                token,
                remoteIp,
              }));
            if (!verified) {
              throw new APIError('FORBIDDEN', { message: TURNSTILE_ERROR_MESSAGE });
            }
          }
        }
        if (ctx.path === '/change-email') {
          const session = await getSessionFromCtx(ctx);
          if (!session) {
            throw new APIError('UNAUTHORIZED');
          }
          const body = ctx.body as { newEmail?: unknown } | undefined;
          if (typeof body?.newEmail === 'string') {
            const normalized = body.newEmail.trim().toLowerCase();
            const [existing] = await db
              .select({ id: userTable.id })
              .from(userTable)
              .where(and(sql`lower(${userTable.email}) = ${normalized}`, ne(userTable.id, session.user.id)))
              .limit(1);
            if (existing) {
              throw new APIError('UNPROCESSABLE_ENTITY', { message: 'Email address is already in use' });
            }
            return { context: { ...ctx, body: { ...(ctx.body as Record<string, unknown>), newEmail: normalized } } };
          }
        }
      }),
    },
    databaseHooks: {
      user: {
        create: {
          after: async (created) => {
            if (env.ADMIN_EMAIL && created.email.toLowerCase() === env.ADMIN_EMAIL.toLowerCase()) {
              await db
                .update(userTable)
                .set({ role: 'admin', updatedAt: new Date() })
                .where(eq(userTable.id, created.id));
            }
          },
        },
      },
    },
    plugins: [
      twoFactor({ issuer: 'Kilder' }),
      admin({ defaultRole: 'user', adminRoles: ['admin'] }),
      bearer(),
      nextCookies(),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
export type AuthSession = Auth['$Infer']['Session'];

let instance: Auth | null = null;

/** Built on first use so `next build` without runtime secrets does not fail. */
export function getAuth(): Auth {
  instance ??= createAuth();
  return instance;
}

export const auth: Auth = new Proxy({} as Auth, {
  get(_target, prop) {
    const real = getAuth();
    const value = Reflect.get(real, prop, real);
    return typeof value === 'function' ? value.bind(real) : value;
  },
});
