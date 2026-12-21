import { deleteSubscription, putSubscription } from '@/server/api/endpoints/subscriptions';

export const dynamic = 'force-dynamic';
export const PUT = putSubscription.handler;
export const DELETE = deleteSubscription.handler;
