import { z } from 'zod';
import { parseTrustedProxies } from './api/client-ip';

const booleanString = z.enum(['true', 'false']).transform((v) => v === 'true');
const emptyToUndefined = <T extends z.ZodTypeAny>(inner: T) =>
  z.preprocess((val) => (typeof val === 'string' && val.trim() === '' ? undefined : val), inner);

const schema = z
  .object({
    DATABASE_URL: z.string().min(1),
    BETTER_AUTH_SECRET: z.string().min(32),
    APP_URL: z.url(),
    APP_NAME: emptyToUndefined(z.string().optional()),
    ADMIN_EMAIL: emptyToUndefined(z.email().optional()),
    RESEND_API_KEY: emptyToUndefined(z.string().optional()),
    EMAIL_FROM: z.string().default('Kilder <noreply@localhost>'),
    EMAIL_TRANSPORT: emptyToUndefined(z.enum(['resend', 'file']).optional()),
    MAIL_DIR: z.string().default('./tmp/mail'),
    MEDIA_DIR: z.string().default('./data/media'),
    SCHEDULER_ENABLED: emptyToUndefined(z.enum(['true', 'false']).optional()),
    UMAMI_SCRIPT_URL: emptyToUndefined(z.url().optional()),
    UMAMI_WEBSITE_ID: emptyToUndefined(z.string().optional()),
    CORS_ORIGINS: emptyToUndefined(z.string().optional()),
    TRUSTED_PROXY_IPS: emptyToUndefined(z.string().optional()).transform((v) =>
      v ? parseTrustedProxies(v) : ([] as readonly string[]),
    ),
    METRICS_TOKEN: emptyToUndefined(z.string().min(16).optional()),
    VAPID_PUBLIC_KEY: emptyToUndefined(z.string().optional()),
    VAPID_PRIVATE_KEY: emptyToUndefined(z.string().optional()),
    VAPID_SUBJECT: emptyToUndefined(z.string().optional()),
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  })
  .transform((v) => ({
    ...v,
    EMAIL_TRANSPORT: v.EMAIL_TRANSPORT ?? (v.RESEND_API_KEY ? ('resend' as const) : ('file' as const)),
    SCHEDULER_ENABLED: v.SCHEDULER_ENABLED !== 'false',
  }));

export type Env = z.infer<typeof schema>;

/** Validates raw env without touching process.env, so tests stay pure. */
export function parseEnv(raw: Record<string, string | undefined>): Env {
  return schema.parse(raw);
}

let cached: Env | null = null;

/** Parsed on first use, so importing a module never fails at build time. */
export function getEnv(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}

/** Clears the cached env so tests can re-parse a changed process.env. */
export function resetEnv(): void {
  cached = null;
}

export const env: Env = new Proxy({} as Env, {
  get: (_target, key) => Reflect.get(getEnv(), key),
});

export { booleanString };
