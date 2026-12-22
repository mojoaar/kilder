import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // DB tests truncate shared tables, so files must not run concurrently.
    fileParallelism: false,
    include: ['src/**/*.test.{ts,tsx}'],
    exclude: ['**/node_modules/**', '**/._*'],
    setupFiles: ['./vitest.setup.ts'],
    env: {
      DATABASE_URL:
        process.env.TEST_DATABASE_URL ?? 'postgres://kilder:kilder@127.0.0.1:5433/kilder_test',
      BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET ?? 'test-secret-test-secret-test-secret!',
      APP_URL: 'http://localhost:3000',
      ADMIN_EMAIL: 'admin@example.test',
        VAPID_PUBLIC_KEY: 'test-public-key',
        VAPID_PRIVATE_KEY: 'test-private-key',
        VAPID_SUBJECT: 'mailto:admin@example.test',
      EMAIL_TRANSPORT: 'file',
      MAIL_DIR: 'tmp/test-mail',
      MEDIA_DIR: 'tmp/test-media',
      NODE_ENV: 'test',
    },
  },
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, 'src') },
  },
});
