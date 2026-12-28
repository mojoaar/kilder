import { getMe } from './endpoints/me';
import { getSources } from './endpoints/sources';
import { deleteSubscription, getSubscriptions, putSubscription } from './endpoints/subscriptions';
import { getItemById, getItems, postItemsRead, putItemState } from './endpoints/items';

export const ALL_ROUTES = [
  getMe,
  getSources,
  getSubscriptions,
  putSubscription,
  deleteSubscription,
  getItems,
  getItemById,
  putItemState,
  postItemsRead,
] as const;
