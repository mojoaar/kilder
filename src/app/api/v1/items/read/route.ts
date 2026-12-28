import { postItemsRead } from '@/server/api/endpoints/items';

import { preflight } from '@/server/api/cors';

export const dynamic = 'force-dynamic';

export const OPTIONS = preflight;
export const POST = postItemsRead.handler;
