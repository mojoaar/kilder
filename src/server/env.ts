import { z } from 'zod';

const booleanString = z.enum(['true', 'false']).transform((v) => v === 'true');

const schema = z
  .object({
    DATABASE_URL: z.string().min(1),
    BETTER_AUTH_SECRET: z.string().min(32),
    APP_URL: z.url(),
    APP_NAME: z.string().optional(),
    ADMIN_EMAIL: z.email().optional(),
    RESEND_API_KEY: z.string().optional(),
    EMAIL_FROM: z.string().default('Kilder <noreply@localhost>'),
    EMAIL_TRANSPORT: z.enum(['resend', 'file']).optional(),
    MAIL_DIR: z.string().default('./tmp/mail'),
    MEDIA_DIR: z.string().default('./data/media'),
    SCHEDULER_ENABLED: z.enum(['true', 'false']).optional(),
    UMAMI_SCRIPT_URL: z.url().optional(),
    UMAMI_WEBSITE_ID: z.string().optional(),
    CORS_ORIGINS: z.string().optional(),
    METRICS_TOKEN: z.string().min(16).optional(),
    VAPID_PUBLIC_KEY: z.string().optional(),
    VAPID_PRIVATE_KEY: z.string().optional(),
    VAPID_SUBJECT: z.string().optional(),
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

export const env: Env = new Proxy({} as Env, {
  get: (_target, key) => Reflect.get(getEnv(), key),
});

export { booleanString };
