import { NextRequest } from 'next/server';
import createMiddleware from 'next-intl/middleware';
import { contentSecurityPolicy } from '@/lib/security/csp';
import { routing } from '@/i18n/routing';

const handleI18nRouting = createMiddleware(routing);

function umamiOrigin(): string[] {
  const raw = process.env.UMAMI_SCRIPT_URL;
  if (!raw) return [];
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' || url.protocol === 'http:' ? [url.origin] : [];
  } catch {
    return [];
  }
}

/** Next 16 runs this before every page request (the old middleware.ts slot). */
export function proxy(request: NextRequest) {
  const isProduction = process.env.NODE_ENV === 'production';
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const csp = contentSecurityPolicy(nonce, isProduction, { connectOrigins: umamiOrigin() });
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('content-security-policy', csp);
  const response = handleI18nRouting(new NextRequest(request, { headers: requestHeaders }));
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  matcher: [
    {
      // Everything but static assets, feeds, API routes and the service worker.
      source:
        '/((?!api|feeds|_next/static|_next/image|favicon.ico|icon.svg|icons/|fonts/|sw.js|manifest.webmanifest|robots.txt|sitemap.xml).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
