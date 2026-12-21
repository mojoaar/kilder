import { headers } from 'next/headers';
import { getAuth } from './auth';

export async function getSession() {
  const session = await getAuth().api.getSession({ headers: await headers() });
  return session ?? null;
}

export async function getCurrentUser() {
  const session = await getSession();
  return session?.user ?? null;
}
