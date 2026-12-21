import { mkdirSync, rmSync } from 'node:fs';
import { closeDb } from '@/server/db';
import { runMigrations } from '@/server/db/migrate';
import { resetDb } from '@/test/db';
import { seedSourcesAndItems } from '@/test/seed';

export default async function globalSetup(): Promise<void> {
  const mailDir = process.env.MAIL_DIR ?? 'tmp/e2e-mail';
  rmSync(mailDir, { recursive: true, force: true });
  mkdirSync(mailDir, { recursive: true });

  await runMigrations();
  await resetDb();
  await seedSourcesAndItems();
  await closeDb();
}
