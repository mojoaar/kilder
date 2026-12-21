import { eq } from 'drizzle-orm';
import { db } from '@/server/db';
import { user } from '@/server/db/schema';
import { defineRoute } from '../handler';
import { ApiError } from '../http';
import { meSchema } from '../schemas';

export const getMe = defineRoute({
  method: 'GET',
  path: '/api/v1/me',
  summary: 'Get the authenticated user',
  scope: 'read:me',
  output: meSchema,
  handler: async ({ identity }) => {
    const [row] = await db
      .select({ id: user.id, name: user.name, email: user.email, role: user.role, locale: user.locale })
      .from(user)
      .where(eq(user.id, identity.userId));
    if (!row) throw new ApiError(404, 'not_found', 'User not found');
    return { id: row.id, name: row.name, email: row.email, role: row.role ?? 'user', locale: row.locale ?? 'en' };
  },
});
