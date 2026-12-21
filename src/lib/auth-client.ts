'use client';

import { createAuthClient } from 'better-auth/react';
import { adminClient, inferAdditionalFields, twoFactorClient } from 'better-auth/client/plugins';
import type { Auth } from '@/server/auth/auth';

export const authClient = createAuthClient({
  plugins: [inferAdditionalFields<Auth>(), twoFactorClient(), adminClient()],
});
