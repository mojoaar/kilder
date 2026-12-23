import { toNextJsHandler } from 'better-auth/next-js';
import { getAuth } from '@/server/auth/auth';
import { withClientIp } from '@/server/api/client-ip';
import { getEnv } from '@/server/env';

export const { GET, POST } = toNextJsHandler((request) =>
  getAuth().handler(withClientIp(request, getEnv().TRUSTED_PROXY_IPS)),
);
