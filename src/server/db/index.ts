import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { getEnv } from '../env';

type Client = ReturnType<typeof postgres>;
type Database = ReturnType<typeof drizzle>;

let realClient: Client | null = null;
let realDb: Database | null = null;

function getClient(): Client {
  if (!realClient) realClient = postgres(getEnv().DATABASE_URL, { max: 10 });
  return realClient;
}

function getDb(): Database {
  if (!realDb) realDb = drizzle(getClient());
  return realDb;
}

/** Lazy proxies so importing a module never reads env or opens a pool at build time. */
export const db: Database = new Proxy({} as Database, {
  get(_target, prop) {
    const real = getDb();
    const value = Reflect.get(real, prop, real);
    return typeof value === 'function' ? value.bind(real) : value;
  },
});

export const client: Client = new Proxy({} as Client, {
  get(_target, prop) {
    const real = getClient();
    const value = Reflect.get(real, prop, real);
    return typeof value === 'function' ? value.bind(real) : value;
  },
});

export async function closeDb(): Promise<void> {
  if (realClient) {
    await realClient.end({ timeout: 5 });
    realClient = null;
    realDb = null;
  }
}
