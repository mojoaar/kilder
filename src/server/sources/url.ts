const TRACKING_PARAMS = new Set(['fbclid', 'gclid', 'mc_cid', 'mc_eid', 'igshid', 'ref']);

/** Normalizes an article URL so variants of the same link dedupe to one item. */
export function canonicalizeUrl(raw: string): string {
  const url = new URL(raw);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`Unsupported URL: ${raw}`);
  }
  url.hash = '';
  url.hostname = url.hostname.toLowerCase();
  const keep = [...url.searchParams.entries()]
    .filter(([name]) => {
      const lower = name.toLowerCase();
      return !lower.startsWith('utm_') && !TRACKING_PARAMS.has(lower);
    })
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  url.search = '';
  for (const [name, value] of keep) url.searchParams.append(name, value);
  if (url.pathname.length > 1 && url.pathname.endsWith('/')) {
    url.pathname = url.pathname.replace(/\/+$/, '');
  }
  // Computerworld changes article slugs when headlines are corrected; the numeric article id is stable.
  if (/(^|\.)computerworld\.dk$/.test(url.hostname)) {
    const match = /^\/art\/(\d+)(?:\/|$)/.exec(url.pathname);
    if (match) {
      url.protocol = 'https:';
      url.hostname = 'www.computerworld.dk';
      url.pathname = `/art/${match[1]}`;
      url.search = '';
    }
  }
  return url.toString();
}
