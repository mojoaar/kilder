import { sql } from 'drizzle-orm';
import { APP_VERSION } from '@/lib/version';
import { db } from '@/server/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await db.execute(sql`select 1`);
    return Response.json({ status: 'ok', version: APP_VERSION });
  } catch {
    return Response.json({ status: 'error', version: APP_VERSION }, { status: 503 });
  }
}
