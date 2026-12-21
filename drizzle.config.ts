import { defineConfig } from 'drizzle-kit';

// Generate into a temp dir on macOS volumes that litter folders with AppleDouble `._*`
// files (drizzle-kit parses every file in the meta folder), then copy the real files.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/server/db/schema.ts',
  out: process.env.DRIZZLE_OUT ?? './db/migrations',
  dbCredentials: { url: process.env.DATABASE_URL ?? '' },
});
