import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import type { Role } from '../db/schema';
import { getSession } from './session';

const rank: Record<Role, number> = { user: 1, admin: 2 };

type AccessContext = { role: string };

function toRole(role: string | null | undefined): Role {
  return role === 'admin' ? 'admin' : 'user';
}

/** Where to send the visitor, or `null` when they may stay. Pure, so it is testable. */
export function accessRedirect(ctx: AccessContext | null, required: Role): '/login' | '/' | null {
  if (!ctx) return '/login';
  return rank[toRole(ctx.role)] >= rank[required] ? null : '/';
}

export function localizedPath(locale: string, path: '/login' | '/'): string {
  if (locale === 'en') return path;
  return path === '/' ? `/${locale}` : `/${locale}${path}`;
}

async function require(required: Role) {
  const session = await getSession();
  const target = accessRedirect(session ? { role: session.user.role ?? 'user' } : null, required);
  if (target || !session) {
    const locale = await getLocale();
    redirect(localizedPath(locale, target ?? '/login'));
  }
  return session.user;
}

export const requireUser = () => require('user');
export const requireAdmin = () => require('admin');
