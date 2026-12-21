import { deleteSubscription, putSubscription } from '@/server/api/endpoints/subscriptions';

import { preflight } from '@/server/api/cors';

export const dynamic = 'force-dynamic';

export const OPTIONS = preflight;
export const PUT = putSubscription.handler;
export const DELETE = deleteSubscription.handler;
