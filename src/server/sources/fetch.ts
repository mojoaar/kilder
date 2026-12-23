import { lookup as dnsLookup } from 'node:dns/promises';
import { request as httpRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import type { LookupFunction } from 'node:net';
import { Readable } from 'node:stream';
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

export type Lookup = (host: string) => Promise<{ address: string }[]>;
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

function parseIpv4(ip: string): number[] | null {
  const m = ip.match(IPV4);
  if (!m) return null;
  const octets = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  return octets.some((n) => n > 255) ? null : octets;
}

function isPrivateIpv4([a, b]: number[]): boolean {
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b! >= 64 && b! <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b! >= 16 && b! <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a! >= 224) return true;
  return false;
}

/** Expands any IPv6 literal (including ::ffff:7f00:1 and dotted forms) to 8 hextets. */
function parseIpv6(input: string): number[] | null {
  if (!input.includes(':')) return null;
  let ip = input;
  let tailV4: number[] | null = null;
  const lastColon = ip.lastIndexOf(':');
  const tail = ip.slice(lastColon + 1);
  if (tail.includes('.')) {
    tailV4 = parseIpv4(tail);
    if (!tailV4) return null;
    ip = `${ip.slice(0, lastColon + 1)}0:0`;
  }
  const halves = ip.split('::');
  if (halves.length > 2) return null;
  const groups = (part: string) => (part === '' ? [] : part.split(':'));
  let parts: string[];
  if (halves.length === 2) {
    const left = groups(halves[0]!);
    const right = groups(halves[1]!);
    const missing = 8 - left.length - right.length;
    if (missing < 0) return null;
    parts = [...left, ...Array<string>(missing).fill('0'), ...right];
  } else {
    parts = groups(ip);
  }
  if (parts.length !== 8) return null;
  const hextets = parts.map((part) => (/^[0-9a-f]{1,4}$/.test(part) ? parseInt(part, 16) : NaN));
  if (hextets.some(Number.isNaN)) return null;
  if (tailV4) {
    hextets[6] = (tailV4[0]! << 8) | tailV4[1]!;
    hextets[7] = (tailV4[2]! << 8) | tailV4[3]!;
  }
  return hextets;
}

function isPrivateIpv6(hextets: number[]): boolean {
  if (hextets.every((h) => h === 0)) return true;
  if (hextets.slice(0, 7).every((h) => h === 0) && hextets[7] === 1) return true;
  // IPv4-mapped (::ffff:0:0/96) and IPv4-compatible (::/96) embed an IPv4 address in the last 32 bits.
  if (hextets.slice(0, 5).every((h) => h === 0) && (hextets[5] === 0xffff || hextets[5] === 0)) {
    const v4 = [hextets[6]! >> 8, hextets[6]! & 0xff, hextets[7]! >> 8, hextets[7]! & 0xff];
    return isPrivateIpv4(v4);
  }
  const first = hextets[0]!;
  if ((first & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((first & 0xffc0) === 0xfe80) return true; // fe80::/10 link local
  if ((first & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  return false;
}

export function isPrivateIp(input: string): boolean {
  let ip = input.trim().toLowerCase();
  if (ip.startsWith('[') && ip.endsWith(']')) ip = ip.slice(1, -1);
  const zone = ip.indexOf('%');
  if (zone >= 0) ip = ip.slice(0, zone);
  const v4 = parseIpv4(ip);
  if (v4) return isPrivateIpv4(v4);
  if (!ip.includes(':')) return false;
  const v6 = parseIpv6(ip);
  return v6 ? isPrivateIpv6(v6) : false;
}

const defaultLookup: Lookup = async (host) => dnsLookup(host, { all: true });

export async function resolveFetchableUrl(url: URL, lookup: Lookup = defaultLookup): Promise<string[]> {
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
    return [host];
  }
  let resolved: { address: string }[] | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const result = await lookup(host);
      if (result.length > 0) {
        resolved = result;
        break;
      }
    } catch {
      // transient resolver failure: one quick retry
    }
  }
  if (!resolved) throw new ScrapeError('fetch', `DNS lookup failed for ${host}`);
  const addresses = resolved.map((entry) => entry.address);
  if (addresses.some((address) => isPrivateIp(address))) {
    throw new ScrapeError('fetch', `Host resolves to a private address: ${host}`);
  }
  return addresses;
}

export async function assertFetchableUrl(url: URL, lookup: Lookup = defaultLookup): Promise<void> {
  await resolveFetchableUrl(url, lookup);
}

/** Connection-time DNS lookup pinned to the addresses that passed validation. */
export function pinnedLookup(addresses: string[]) {
  const entries = addresses.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
  return (
    _hostname: string,
    options: unknown,
    callback: (err: Error | null, address: unknown, family?: number) => void,
  ) => {
    const wantsAll = Boolean(options && typeof options === 'object' && (options as { all?: boolean }).all);
    if (wantsAll) callback(null, entries);
    else callback(null, entries[0]!.address, entries[0]!.family);
  };
}

function toResponse(res: IncomingMessage): Response {
  const headers = new Headers();
  for (const [key, value] of Object.entries(res.headers)) {
    if (value === undefined) continue;
    headers.set(key, Array.isArray(value) ? value.join(', ') : value);
  }
  const status = res.statusCode ?? 0;
  const body =
    status === 204 || status === 304 ? null : (Readable.toWeb(res) as unknown as ReadableStream<Uint8Array>);
  return new Response(body, { status, headers });
}

export function pinnedRequest(
  url: URL,
  addresses: string[],
  opts: { userAgent: string; accept: string; timeoutMs: number },
): Promise<Response> {
  const requestFn = url.protocol === 'https:' ? httpsRequest : httpRequest;
  return new Promise((resolve, reject) => {
    let settled = false;
    const fail = (error: unknown) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    const req = requestFn(
      url,
      {
        method: 'GET',
        headers: { 'User-Agent': opts.userAgent, Accept: opts.accept },
        lookup: pinnedLookup(addresses) as unknown as LookupFunction,
        signal: AbortSignal.timeout(opts.timeoutMs),
      },
      (res) => {
        try {
          resolve(toResponse(res));
        } catch (error) {
          // `new Response` throws on an out-of-range status; stop the stream and reject instead of crashing.
          res.destroy();
          fail(error);
        }
      },
    );
    req.on('error', fail);
    req.end();
  });
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export async function fetchBytes(
  rawUrl: string,
  opts: FetchOptions = {},
): Promise<{ bytes: Buffer; contentType: string; finalUrl: string }> {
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
    const addresses = await resolveFetchableUrl(current, lookup);
    let res: Response;
    try {
      res = opts.request
        ? await opts.request(current.toString(), {
            method: 'GET',
            redirect: 'manual',
            headers: { 'User-Agent': userAgent, Accept: accept },
            signal: AbortSignal.timeout(timeoutMs),
          })
        : await pinnedRequest(current, addresses, { userAgent, accept, timeoutMs });
    } catch (error) {
      throw new ScrapeError('fetch', `Fetch failed: ${(error as Error).message}`);
    }
    if (REDIRECT_STATUSES.has(res.status)) {
      const location = res.headers.get('location');
      if (!location) throw new ScrapeError('fetch', `Redirect without location (${res.status})`);
      if (hop === maxRedirects) throw new ScrapeError('fetch', 'Too many redirects');
      await res.body?.cancel().catch(() => undefined);
      try {
        current = new URL(location, current);
      } catch {
        throw new ScrapeError('fetch', 'Invalid redirect location');
      }
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      throw new ScrapeError('fetch', `HTTP ${res.status}`);
    }
    const declared = Number(res.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > maxBytes) {
      await res.body?.cancel().catch(() => undefined);
      throw new ScrapeError('fetch', 'Response too large');
    }
    const chunks: Buffer[] = [];
    let size = 0;
    try {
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
    } catch (error) {
      if (error instanceof ScrapeError) throw error;
      throw new ScrapeError('fetch', error instanceof Error ? error.message : 'Body read failed');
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
