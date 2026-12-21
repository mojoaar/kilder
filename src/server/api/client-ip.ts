/** First x-forwarded-for hop, else x-real-ip. Assumes a trusted reverse proxy in production. */
export function clientIp(headers: Headers | undefined): string {
  const forwarded = headers?.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return headers?.get('x-real-ip')?.trim() || 'unknown';
}
