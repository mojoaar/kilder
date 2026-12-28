export type ApiExample = {
  request: string;
  response: string | null;
};

const AUTH = '-H "Authorization: Bearer $KILDER_TOKEN"';

const ITEM = {
  id: '11111111-1111-1111-1111-111111111111',
  sourceId: '22222222-2222-2222-2222-222222222222',
  sourceKey: 'dr',
  sourceName: 'DR',
  title: 'Danish climate news',
  url: 'https://www.dr.dk/nyheder/indland/danish-climate-news',
  section: 'Indland',
  publishedAt: '2026-12-22T09:15:00.000Z',
  teaser: 'A short introduction to the story.',
  imageUrl: 'https://kilder.example.com/api/media/11111111-1111-1111-1111-111111111111.webp',
  firstSeenAt: '2026-12-22T09:20:00.000Z',
  displayMode: 'teaser',
  tags: ['denmark', 'news'],
  saved: false,
  read: false,
};

/** Highlighted request/response examples keyed by "METHOD /openapi/path". */
export const API_EXAMPLES: Record<string, ApiExample> = {
  'GET /api/v1/me': {
    request: `curl ${AUTH} \\\n  "$APP_URL/api/v1/me"`,
    response: JSON.stringify(
      {
        id: '33333333-3333-3333-3333-333333333333',
        name: 'Ada Lovelace',
        email: 'ada@example.com',
        role: 'user',
        locale: 'en',
      },
      null,
      2,
    ),
  },
  'GET /api/v1/sources': {
    request: `curl ${AUTH} \\\n  "$APP_URL/api/v1/sources"`,
    response: JSON.stringify(
      {
        data: [
          { key: 'dr', name: 'DR', url: 'https://www.dr.dk/nyheder', enabled: true, stale: false },
          { key: 'tv2', name: 'TV2', url: 'https://nyheder.tv2.dk', enabled: true, stale: false },
          { key: 'example', name: 'Example News', url: 'https://example.com/feed.xml', enabled: true, stale: true },
        ],
      },
      null,
      2,
    ),
  },
  'GET /api/v1/subscriptions': {
    request: `curl ${AUTH} \\\n  "$APP_URL/api/v1/subscriptions"`,
    response: JSON.stringify(
      {
        data: [
          {
            sourceKey: 'dr',
            sourceName: 'DR',
            displayMode: 'teaser',
            tags: ['denmark', 'news'],
            createdAt: '2026-12-20T18:02:11.000Z',
          },
        ],
      },
      null,
      2,
    ),
  },
  'PUT /api/v1/subscriptions/{sourceKey}': {
    request: `curl -X PUT ${AUTH} \\\n  -H "Content-Type: application/json" \\\n  -d '{"displayMode":"teaser","tags":["denmark","news"]}' \\\n  "$APP_URL/api/v1/subscriptions/dr"`,
    response: JSON.stringify(
      { sourceKey: 'dr', displayMode: 'teaser', tags: ['denmark', 'news'] },
      null,
      2,
    ),
  },
  'DELETE /api/v1/subscriptions/{sourceKey}': {
    request: `curl -X DELETE ${AUTH} \\\n  "$APP_URL/api/v1/subscriptions/dr"`,
    response: null,
  },
  'GET /api/v1/items': {
    request: `curl ${AUTH} \\\n  "$APP_URL/api/v1/items?limit=10&source=dr&order=desc"`,
    response: JSON.stringify(
      {
        data: [ITEM],
        page: {
          nextCursor: 'eyJwdWJsaXNoZWRBdCI6IjIwMjYtMTItMjJUMDk6MTU6MDAuMDAwWiIsImlkIjoiMTExMTExMTEtMTExMS0xMTExLTExMTEtMTExMTExMTExMTExIn0',
          hasMore: true,
          total: 42,
        },
      },
      null,
      2,
    ),
  },
  'GET /api/v1/items/{id}': {
    request: `curl ${AUTH} \\\n  "$APP_URL/api/v1/items/11111111-1111-1111-1111-111111111111"`,
    response: JSON.stringify(ITEM, null, 2),
  },
  'PUT /api/v1/items/{id}/state': {
    request: `curl -X PUT ${AUTH} \\\n  -H "Content-Type: application/json" \\\n  -d '{"saved":true,"read":true}' \\\n  "$APP_URL/api/v1/items/11111111-1111-1111-1111-111111111111/state"`,
    response: JSON.stringify(
      { itemId: '11111111-1111-1111-1111-111111111111', saved: true, read: true },
      null,
      2,
    ),
  },
  'POST /api/v1/items/read': {
    request: `curl -X POST ${AUTH} \\\n  -H "Content-Type: application/json" \\\n  -d '{"itemIds":["11111111-1111-1111-1111-111111111111"]}' \\\n  "$APP_URL/api/v1/items/read"`,
    response: JSON.stringify({ count: 1 }, null, 2),
  },
};

/** Practical recipes shown at the top of the API docs. */
export const QUICK_START: { key: string; code: string; language: string }[] = [
  {
    key: 'latest',
    code: `curl -H "Authorization: Bearer $KILDER_TOKEN" \\\n  "$APP_URL/api/v1/items?limit=10"`,
    language: 'bash',
  },
  {
    key: 'filter',
    code: `# Only DR\ncurl -H "Authorization: Bearer $KILDER_TOKEN" \\\n  "$APP_URL/api/v1/items?source=dr"\n\n# Only items tagged denmark\ncurl -H "Authorization: Bearer $KILDER_TOKEN" \\\n  "$APP_URL/api/v1/items?tag=denmark"\n\n# Full-text search, best match first\ncurl -H "Authorization: Bearer $KILDER_TOKEN" \\\n  "$APP_URL/api/v1/items?q=climate&order=relevance"`,
    language: 'bash',
  },
  {
    key: 'paginate',
    code: `# First page\ncurl -H "Authorization: Bearer $KILDER_TOKEN" \\\n  "$APP_URL/api/v1/items?limit=20"\n\n# Next page: pass page.nextCursor from the previous response\ncurl -H "Authorization: Bearer $KILDER_TOKEN" \\\n  "$APP_URL/api/v1/items?limit=20&cursor=eyJwdWJsaXNoZWQi..."`,
    language: 'bash',
  },
  {
    key: 'subscribe',
    code: `curl -X PUT -H "Authorization: Bearer $KILDER_TOKEN" \\\n  -H "Content-Type: application/json" \\\n  -d '{"displayMode":"teaser","tags":["denmark","news"]}' \\\n  "$APP_URL/api/v1/subscriptions/dr"`,
    language: 'bash',
  },
  {
    key: 'unsubscribe',
    code: `curl -X DELETE -H "Authorization: Bearer $KILDER_TOKEN" \\\n  "$APP_URL/api/v1/subscriptions/dr"`,
    language: 'bash',
  },
];

export const ERROR_EXAMPLE = JSON.stringify(
  { error: { code: 'rate_limited', message: 'Too many requests' } },
  null,
  2,
);

export const RATE_LIMIT_HEADERS = `HTTP/1.1 429 Too Many Requests\nX-RateLimit-Limit: 60\nX-RateLimit-Remaining: 0\nX-RateLimit-Reset: 1797927600\nContent-Type: application/json\n\n${ERROR_EXAMPLE}`;
