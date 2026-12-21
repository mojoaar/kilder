import { getSubscriptions } from '@/server/api/endpoints/subscriptions';

import { preflight } from '@/server/api/cors';

export const dynamic = 'force-dynamic';

export const OPTIONS = preflight;
export const GET = getSubscriptions.handler;
