import { generateRequestDetails, WebPushError } from 'web-push';
import type { PushSubscription, RequestDetails, SendResult } from 'web-push';
import { request as httpsRequest, type Agent as HttpsAgent } from 'node:https';
import type { LookupFunction } from 'node:net';
import { pinnedLookup, resolveFetchableUrl, ScrapeError, type Lookup } from '../sources/fetch';

export const PUSH_TIMEOUT_MS = 10_000;
export const MAX_PUSH_RESPONSE_BYTES = 65_536;
export const PUSH_CONCURRENCY = 2;
export const MAX_PUSH_SUBSCRIPTIONS_PER_USER = 10;

/** Resolves and validates a push endpoint into the concrete addresses delivery may connect to. */
export type ResolvePushEndpoint = (url: URL, lookup?: Lookup) => Promise<string[]>;

export type PushTransportInput = {
  url: URL;
  addresses: string[];
  details: RequestDetails;
  timeoutMs: number;
  clock: () => number;
  signal?: AbortSignal;
  agent?: HttpsAgent;
};

export type PushTransport = (input: PushTransportInput) => Promise<SendResult>;

export type PushDeliveryOptions = {
  vapidDetails?: { subject: string; publicKey: string; privateKey: string };
  ttl?: number;
  lookup?: Lookup;
  resolve?: ResolvePushEndpoint;
  request?: PushTransport;
  agent?: HttpsAgent;
  clock?: () => number;
  signal?: AbortSignal;
  timeoutMs?: number;
};

function normalizeHeaders(headers: NodeJS.Dict<string | string[]>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (value === undefined) continue;
    out[key.toLowerCase()] = Array.isArray(value) ? value.join(', ') : String(value);
  }
  return out;
}

/**
 * Real transport: one absolute deadline (not a socket-idle timeout) that aborts and
 * destroys the request, a 64KiB response cap that destroys on overflow, and connection
 * DNS pinned to the addresses validated at delivery while the original hostname/SNI
 * is preserved (passing the URL keeps Node's servername derived from the hostname).
 */
export function defaultPushTransport(input: PushTransportInput): Promise<SendResult> {
  return new Promise((resolve, reject) => {
    const { url, addresses, details, timeoutMs, clock, signal, agent } = input;
    let settled = false;
    let received = 0;
    const chunks: Buffer[] = [];
    const start = clock();

    const req = httpsRequest(
      url,
      {
        method: details.method,
        headers: details.headers,
        lookup: pinnedLookup(addresses) as unknown as LookupFunction,
        agent,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        res.on('data', (chunk: Buffer) => {
          received += chunk.length;
          if (received > MAX_PUSH_RESPONSE_BYTES) {
            // Reject synchronously so a clean `end` that races the destroy can never
            // resolve a truncated success, then tear down the socket.
            fail(Object.assign(new Error('Push response too large'), { name: 'PushResponseTooLarge' }));
            req.destroy();
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          if (settled) return;
          settled = true;
          clearTimeout(deadline);
          signal?.removeEventListener('abort', onAbort);
          const headers = normalizeHeaders(res.headers);
          const body = Buffer.concat(chunks).toString('utf8');
          if (status >= 200 && status < 300) resolve({ statusCode: status, body, headers });
          else reject(new WebPushError('Received unexpected response code', status, headers, body, url.toString()));
        });
        res.on('error', fail);
      },
    );

    const deadline = setTimeout(() => {
      req.destroy(
        Object.assign(new Error(`Push delivery timed out after ${clock() - start}ms`), { name: 'PushTimeoutError' }),
      );
    }, timeoutMs);
    deadline.unref();

    const onAbort = () => req.destroy(Object.assign(new Error('Push delivery aborted'), { name: 'AbortError' }));
    if (signal) {
      if (signal.aborted) onAbort();
      else signal.addEventListener('abort', onAbort, { once: true });
    }

    function fail(error: unknown) {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      signal?.removeEventListener('abort', onAbort);
      reject(error);
    }

    req.on('error', fail);
    if (details.body) req.write(details.body);
    req.end();
  });
}

/**
 * Sends one payload to a single subscription. Validates DNS at delivery, requires HTTPS,
 * and pins the connection to the validated addresses. Never follows redirects and never
 * logs endpoints, keys, encrypted bodies, or response contents.
 */
export async function deliverPush(
  subscription: PushSubscription,
  payload: string,
  options: PushDeliveryOptions = {},
): Promise<SendResult> {
  const url = new URL(subscription.endpoint);
  if (url.protocol !== 'https:') {
    throw new ScrapeError('fetch', 'Push endpoint must use https:');
  }
  const resolve = options.resolve ?? resolveFetchableUrl;
  const addresses = await resolve(url, options.lookup);
  const details = generateRequestDetails(subscription, payload, {
    vapidDetails: options.vapidDetails,
    TTL: options.ttl,
  });
  const transport = options.request ?? defaultPushTransport;
  return transport({
    url,
    addresses,
    details,
    timeoutMs: options.timeoutMs ?? PUSH_TIMEOUT_MS,
    clock: options.clock ?? (() => Date.now()),
    signal: options.signal,
    agent: options.agent,
  });
}
