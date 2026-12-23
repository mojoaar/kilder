import { BlockList, isIPv4, isIPv6 } from 'node:net';

function stripBrackets(value: string): string {
  return value.startsWith('[') && value.endsWith(']') ? value.slice(1, -1) : value;
}

/**
 * Parses a comma-separated list of exact IPs or CIDR ranges into a normalized
 * array. Throws on any entry that is not a valid IPv4/IPv6 address or CIDR, so
 * a config typo cannot silently disable proxy trust.
 */
export function parseTrustedProxies(value: string | undefined): readonly string[] {
  if (value === undefined || value.trim() === '') return [];
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '')
    .map((entry) => {
      const slash = entry.indexOf('/');
      const address = stripBrackets(slash === -1 ? entry : entry.slice(0, slash));
      const version = isIPv4(address) ? 4 : isIPv6(address) ? 6 : 0;
      // Node's isIPv6 accepts zone-indexed addresses, which have no stable
      // canonical form; reject them so they can't bypass the trusted set.
      if (version === 0 || address.includes('%')) {
        throw new Error(`Invalid trusted proxy address: ${entry}`);
      }
      if (slash !== -1) {
        const prefix = entry.slice(slash + 1);
        const max = version === 4 ? 32 : 128;
        if (!/^\d+$/.test(prefix) || Number(prefix) > max) {
          throw new Error(`Invalid trusted proxy CIDR prefix: ${entry}`);
        }
        return `${address}/${Number(prefix)}`;
      }
      return address;
    });
}

/**
 * Resolves the client IP for rate-limit identity. Without trusted proxies the
 * forwarded headers are spoofable, so every request collapses to the literal
 * `direct` (a single shared bucket). With trusted proxies the `x-forwarded-for`
 * chain is walked right-to-left, skipping trusted hops, and the first untrusted
 * hop is returned; a malformed or unclassifiable hop fails closed to `unknown`.
 */
export function clientIp(headers: Headers | undefined, trustedProxies?: readonly string[]): string {
  if (!trustedProxies || trustedProxies.length === 0) return 'direct';
  const forwarded = headers?.get('x-forwarded-for');
  if (!forwarded) return 'unknown';

  const trusted = new BlockList();
  for (const entry of trustedProxies) {
    const slash = entry.indexOf('/');
    const address = slash === -1 ? entry : entry.slice(0, slash);
    const type = isIPv6(address) ? 'ipv6' : 'ipv4';
    if (slash === -1) {
      trusted.addAddress(address, type);
    } else {
      trusted.addSubnet(address, Number(entry.slice(slash + 1)), type);
    }
  }

  const hops = forwarded.split(',');
  for (let i = hops.length - 1; i >= 0; i--) {
    const hop = stripBrackets(hops[i]!.trim());
    const type = isIPv4(hop) ? 'ipv4' : isIPv6(hop) ? 'ipv6' : null;
    if (!type || hop.includes('%')) return 'unknown';
    if (!trusted.check(hop, type)) return hop;
  }
  return 'unknown';
}

/**
 * Returns a new request whose `x-kilder-client-ip` header is the resolver
 * result, replacing any client-supplied value while keeping the body intact.
 */
export function withClientIp(request: Request, trustedProxies?: readonly string[]): Request {
  const headers = new Headers(request.headers);
  headers.set('x-kilder-client-ip', clientIp(request.headers, trustedProxies));
  // Next 16 production app routes pass the handler a Proxy around the Request
  // whose internal brand Undici's Request constructor does not recognize, so
  // `new Request(request, …)` throws `ERR_INVALID_URL`. Reconstruct from
  // explicit fields instead; `request.body`/`request.signal` read through the
  // Proxy fine and keep the stream and cancellation intact.
  // `duplex` is required by Undici for streaming bodies but is absent from the
  // DOM `RequestInit` type, hence the cast.
  const init: RequestInit & { duplex?: 'half' } = { method: request.method, headers, signal: request.signal };
  if (request.body !== null) {
    init.body = request.body;
    init.duplex = 'half';
  }
  return new Request(request.url, init);
}
