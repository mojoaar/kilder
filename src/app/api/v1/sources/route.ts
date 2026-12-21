import { getSources } from '@/server/api/endpoints/sources';

import { preflight } from '@/server/api/cors';

export const dynamic = 'force-dynamic';

export const OPTIONS = preflight;
export const GET = getSources.handler;
