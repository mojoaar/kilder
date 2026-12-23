import { defineConfig } from '@playwright/test';

const baseURL = process.env.APP_URL ?? 'http://127.0.0.1:3100';
const port = new URL(baseURL).port || '3100';

const e2eEnv = {
  DATABASE_URL:
    process.env.TEST_DATABASE_URL ??
    process.env.DATABASE_URL ??
    'postgres://kilder:kilder@127.0.0.1:5433/kilder_test',
  BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET ?? 'test-secret-test-secret-test-secret!',
  APP_URL: baseURL,
  ADMIN_EMAIL: process.env.ADMIN_EMAIL ?? 'admin@example.test',
  EMAIL_TRANSPORT: 'file',
  MAIL_DIR: process.env.MAIL_DIR ?? 'tmp/e2e-mail',
  MEDIA_DIR: process.env.MEDIA_DIR ?? 'tmp/e2e-media',
  SCHEDULER_ENABLED: 'false',
  AUTH_RATE_LIMIT: 'false',
  // Expose a VAPID public key so the settings push section renders its
  // capability branches (instead of "not configured") in the browser tests.
  VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY ?? 'BP-e2e-test-vapid-public-key',
} as const;

for (const [key, value] of Object.entries(e2eEnv)) {
  process.env[key] ??= value;
}

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  fullyParallel: false,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  globalSetup: './e2e/global-setup.ts',
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `npm run start -- -p ${port}`,
    url: `${baseURL}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { ...process.env, ...e2eEnv, NODE_ENV: 'production' },
  },
});
