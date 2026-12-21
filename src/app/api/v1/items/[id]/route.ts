import { getItemById } from '@/server/api/endpoints/items';

import { preflight } from '@/server/api/cors';

export const dynamic = 'force-dynamic';

export const OPTIONS = preflight;
export const GET = getItemById.handler;
