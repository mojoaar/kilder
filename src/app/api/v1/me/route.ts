import { getMe } from '@/server/api/endpoints/me';

import { preflight } from '@/server/api/cors';

export const dynamic = 'force-dynamic';

export const OPTIONS = preflight;
export const GET = getMe.handler;
