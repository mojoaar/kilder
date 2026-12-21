import { lookup as dnsLookup } from 'node:dns/promises';
import { getEnv } from '../env';

export type ScrapeErrorCode = 'fetch' | 'empty' | 'invalid';

export class ScrapeError extends Error {
  constructor(
    public code: ScrapeErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ScrapeError';
  }
}

export const MAX_BYTES = 2 * 1024 * 1024;
export const TIMEOUT_MS = 10_000;
export const MAX_REDIRECTS = 3;

export type Lookup = (host: string) => Promise<{ address: string }>;
export type FetchOptions = {
  maxBytes?: number;
  timeoutMs?: number;
  userAgent?: string;
  lookup?: Lookup;
  maxRedirects?: number;
  request?: typeof fetch;
  accept?: string;
};

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

export function isPrivateIp(input: string): boolean {
  let ip = input.trim().toLowerCase();
  if (ip.startsWith('[') && ip.endsWith(']')) ip = ip.slice(1, -1);
  const zone = ip.indexOf('%');
  if (zone >= 0) ip = ip.slice(0, zone);
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) ip = mapped[1]!;
  const v4 = ip.match(IPV4);
  if (v4) {
    const a = Number(v4[1]);
    const b = Number(v4[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }
  if (!ip.includes(':')) return false;
  if (ip === '::' || ip === '::1') return true;
  const first = ip.split(':')[0] ?? '';
  if (/^f[cd]/.test(first)) return true;
  if (/^fe[89ab]/.test(first)) return true;
  if (/^ff/.test(first)) return true;
  return false;
}

const defaultLookup: Lookup = async (host) => {
  const result = await dnsLookup(host);
  return { address: result.address };
};

export async function assertFetchableUrl(
  url: URL,
  lookup: Lookup = defaultLookup,
): Promise<void> {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ScrapeError('fetch', `URL scheme not allowed: ${url.protocol}`);
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) throw new ScrapeError('fetch', 'URL has no host');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) {
    throw new ScrapeError('fetch', `Host not allowed: ${host}`);
  }
  if (IPV4.test(host) || host.includes(':')) {
    if (isPrivateIp(host)) throw new ScrapeError('fetch', `Private address not allowed: ${host}`);
    return;
  }
  let resolved: { address: string };
  try {
    resolved = await lookup(host);
  } catch {
    throw new ScrapeError('fetch', `DNS lookup failed for ${host}`);
  }
  if (isPrivateIp(resolved.address)) {
    throw new ScrapeError('fetch', `Host resolves to a private address: ${host}`);
  }
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export async function fetchBytes(
  rawUrl: string,
  opts: FetchOptions = {},
): Promise<{ bytes: Buffer; contentType: string; finalUrl: string }> {
  const request = opts.request ?? fetch;
  const lookup = opts.lookup ?? defaultLookup;
  const maxBytes = opts.maxBytes ?? MAX_BYTES;
  const timeoutMs = opts.timeoutMs ?? TIMEOUT_MS;
  const maxRedirects = opts.maxRedirects ?? MAX_REDIRECTS;
  const userAgent = opts.userAgent ?? `Kilder/1.0 (+${getEnv().APP_URL})`;
  const accept =
    opts.accept ?? 'text/html,application/xhtml+xml,application/xml,image/*;q=0.8,*/*;q=0.5';

  let current: URL;
  try {
    current = new URL(rawUrl);
  } catch {
    throw new ScrapeError('fetch', 'Invalid URL');
  }

  for (let hop = 0; hop <= maxRedirects; hop++) {
    await assertFetchableUrl(current, lookup);
    let res: Response;
    try {
      res = await request(current.toString(), {
        method: 'GET',
        redirect: 'manual',
        headers: { 'User-Agent': userAgent, Accept: accept },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      throw new ScrapeError('fetch', `Fetch failed: ${(error as Error).message}`);
    }
    if (REDIRECT_STATUSES.has(res.status)) {
      const location = res.headers.get('location');
      if (!location) throw new ScrapeError('fetch', `Redirect without location (${res.status})`);
      if (hop === maxRedirects) throw new ScrapeError('fetch', 'Too many redirects');
      try {
        current = new URL(location, current);
      } catch {
        throw new ScrapeError('fetch', 'Invalid redirect location');
      }
      continue;
    }
    if (!res.ok) throw new ScrapeError('fetch', `HTTP ${res.status}`);
    const declared = Number(res.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new ScrapeError('fetch', 'Response too large');
    }
    const chunks: Buffer[] = [];
    let size = 0;
    if (res.body) {
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        size += value.byteLength;
        if (size > maxBytes) {
          await reader.cancel().catch(() => undefined);
          throw new ScrapeError('fetch', 'Response too large');
        }
        chunks.push(Buffer.from(value));
      }
    } else {
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.byteLength > maxBytes) throw new ScrapeError('fetch', 'Response too large');
      chunks.push(buf);
    }
    return {
      bytes: Buffer.concat(chunks),
      contentType: res.headers.get('content-type') ?? '',
      finalUrl: current.toString(),
    };
  }
  throw new ScrapeError('fetch', 'Too many redirects');
}

export async function fetchText(
  url: string,
  opts: FetchOptions = {},
): Promise<{ text: string; finalUrl: string }> {
  const res = await fetchBytes(url, {
    ...opts,
    accept: opts.accept ?? 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.5',
  });
  return { text: res.bytes.toString('utf8'), finalUrl: res.finalUrl };
}
