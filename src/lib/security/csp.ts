/**
 * Per-request Content-Security-Policy. Scripts carry a nonce with
 * 'strict-dynamic' (Next stamps the nonce on its own scripts); styles keep
 * 'unsafe-inline' because components use inline style attributes.
 */
export function contentSecurityPolicy(
  nonce: string | null,
  isProduction: boolean,
  opts: { connectOrigins?: string[] } = {},
): string {
  const scripts = nonce
    ? `'self' 'nonce-${nonce}' 'strict-dynamic'${isProduction ? '' : " 'unsafe-eval'"}`
    : `'self' 'unsafe-inline'${isProduction ? '' : " 'unsafe-eval'"}`;
  return [
    "default-src 'self'",
    `script-src ${scripts}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src ${["'self'", ...(opts.connectOrigins ?? [])].join(' ')}`,
    "worker-src 'self' blob:",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    ...(isProduction ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
}
