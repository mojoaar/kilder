import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import {
  assertFetchableUrl,
  fetchBytes,
  isPrivateIp,
  pinnedLookup,
  pinnedRequest,
  resolveFetchableUrl,
  ScrapeError,
} from './fetch';

const publicLookup = async () => [{ address: '93.184.216.34' }];

function fakeRequest(handler: (url: string) => Response | Promise<Response>): typeof fetch {
  return (async (input: string | URL | Request) => handler(String(input))) as typeof fetch;
}

describe('isPrivateIp', () => {
  it('blocks loopback, private, link-local and mapped addresses', () => {
    for (const ip of [
      '127.0.0.1',
      '10.1.2.3',
      '172.16.0.1',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '::1',
      'fc00::1',
      'fd12::1',
      'fe80::1',
      '::ffff:127.0.0.1',
      '::ffff:7f00:1',
      '::ffff:a00:1',
      '::ffff:a9fe:a9fe',
      '0:0:0:0:0:ffff:7f00:1',
      '::7f00:1',
    ]) {
      expect(isPrivateIp(ip), ip).toBe(true);
    }
  });
  it('allows public addresses', () => {
    for (const ip of ['93.184.216.34', '1.1.1.1', '2606:2800:220:1:248:1893:25c8:1946']) {
      expect(isPrivateIp(ip), ip).toBe(false);
    }
  });
});

describe('fetchBytes', () => {
  it('rejects non-http schemes and private hosts before fetching', async () => {
    const request = fakeRequest(() => {
      throw new Error('should not fetch');
    });
    for (const url of [
      'ftp://example.com/',
      'file:///etc/passwd',
      'http://127.0.0.1/',
      'http://10.1.2.3/',
      'http://[::1]/',
      'http://localhost/',
      'http://printer.local/',
    ]) {
      await expect(fetchBytes(url, { lookup: publicLookup, request })).rejects.toBeInstanceOf(ScrapeError);
    }
  });

  it('rejects canonical IPv4-mapped IPv6 URLs before fetching', async () => {
    const request = fakeRequest(() => {
      throw new Error('should not fetch');
    });
    for (const raw of ['http://[::ffff:127.0.0.1]/', 'http://[::ffff:a9fe:a9fe]/', 'http://[::ffff:10.1.2.3]/']) {
      await expect(
        assertFetchableUrl(new URL(raw), publicLookup),
      ).rejects.toThrow(/private/i);
      await expect(fetchBytes(raw, { lookup: publicLookup, request })).rejects.toThrow(/private/i);
    }
  });

  it('rejects a hostname that resolves to a private address', async () => {
    const request = fakeRequest(() => new Response('ok'));
    await expect(
      fetchBytes('https://evil.example/', {
        lookup: async () => [{ address: '169.254.169.254' }],
        request,
      }),
    ).rejects.toThrow(/private/i);
  });

  it('rejects when any resolved address is private', async () => {
    const request = fakeRequest(() => new Response('ok'));
    await expect(
      fetchBytes('https://mixed.example/', {
        lookup: async () => [{ address: '93.184.216.34' }, { address: '::1' }],
        request,
      }),
    ).rejects.toThrow(/private/i);
  });

  it('pins the connection lookup to the validated addresses only', () => {
    const pinned = pinnedLookup(['93.184.216.34']);
    let all: unknown;
    pinned('rebind.example', { all: true }, (err: unknown, addresses: unknown) => {
      expect(err).toBeNull();
      all = addresses;
    });
    expect(all).toEqual([{ address: '93.184.216.34', family: 4 }]);
    let single: unknown;
    pinned('rebind.example', {}, (err: unknown, address: unknown, family: unknown) => {
      expect(err).toBeNull();
      single = { address, family };
    });
    expect(single).toEqual({ address: '93.184.216.34', family: 4 });
  });

  it('blocks a redirect to loopback', async () => {
    const request = fakeRequest(
      () => new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/admin' } }),
    );
    await expect(
      fetchBytes('https://example.com/a', { lookup: publicLookup, request }),
    ).rejects.toThrow(/private|not allowed/i);
  });

  it('follows a public redirect and returns bytes', async () => {
    const request = fakeRequest((url) =>
      url.endsWith('/old')
        ? new Response(null, { status: 301, headers: { location: 'https://example.com/new' } })
        : new Response('<html>hi</html>', { headers: { 'content-type': 'text/html' } }),
    );
    const res = await fetchBytes('https://example.com/old', { lookup: publicLookup, request });
    expect(res.finalUrl).toBe('https://example.com/new');
    expect(res.bytes.toString('utf8')).toBe('<html>hi</html>');
    expect(res.contentType).toContain('text/html');
  });

  it('rejects a body larger than maxBytes', async () => {
    const request = fakeRequest(() => new Response('x'.repeat(100)));
    await expect(
      fetchBytes('https://example.com/', { lookup: publicLookup, request, maxBytes: 10 }),
    ).rejects.toThrow(/large/i);
  });

  it('rejects non-ok responses', async () => {
    const request = fakeRequest(() => new Response('nope', { status: 500 }));
    await expect(
      fetchBytes('https://example.com/', { lookup: publicLookup, request }),
    ).rejects.toThrow(/500/);
  });
});

describe('DNS retry', () => {
  it('retries a transient lookup failure once', async () => {
    let calls = 0;
    const lookup = async () => {
      calls++;
      if (calls === 1) throw new Error('temporary');
      return [{ address: '93.184.216.34' }];
    };
    await expect(resolveFetchableUrl(new URL('https://retry.example/'), lookup)).resolves.toEqual(['93.184.216.34']);
    expect(calls).toBe(2);
  });

  it('gives up after two failed lookups', async () => {
    let calls = 0;
    const lookup = async () => {
      calls++;
      throw new Error('down');
    };
    await expect(resolveFetchableUrl(new URL('https://down.example/'), lookup)).rejects.toThrow(/DNS lookup failed/);
    expect(calls).toBe(2);
  });
});

describe('fetchBytes stream failures', () => {
  it('wraps mid-stream read errors in ScrapeError(fetch)', async () => {
    let chunk = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunk++;
        if (chunk === 1) {
          controller.enqueue(new TextEncoder().encode('hello '));
        } else {
          controller.error(new TypeError('Socket closed unexpectedly'));
        }
      },
    });
    const request = fakeRequest(() => new Response(stream, { status: 200 }));
    await expect(fetchBytes('https://stream.example/', { lookup: publicLookup, request })).rejects.toSatisfy(
      (err: unknown) => err instanceof ScrapeError && err.code === 'fetch',
    );
  });
});

describe('fetchBytes invalid upstream status', () => {
  it('rejects the fetch promise instead of crashing on an out-of-range status', async () => {
    const uncaught: unknown[] = [];
    const onUncaught = (err: unknown) => uncaught.push(err);
    process.once('uncaughtException', onUncaught);

    const server = createServer((_req, res) => {
      res.writeHead(600);
      res.end('bad status');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;

    try {
      let settled = false;
      let rejection: unknown = null;
      await Promise.race([
        pinnedRequest(new URL(`http://127.0.0.1:${port}/`), ['127.0.0.1'], {
          userAgent: 'kilder-test',
          accept: '*/*',
          timeoutMs: 5000,
        }).then(
          () => {
            settled = true;
          },
          (err: unknown) => {
            settled = true;
            rejection = err;
          },
        ),
        new Promise<void>((resolve) => setTimeout(resolve, 1500)),
      ]);

      expect(settled).toBe(true);
      expect(rejection).toBeInstanceOf(RangeError);
      expect(uncaught).toHaveLength(0);
    } finally {
      process.removeListener('uncaughtException', onUncaught);
      server.closeAllConnections();
      server.close();
    }
  });

  it('wraps a response conversion failure in ScrapeError(fetch) for callers', async () => {
    const request = fakeRequest(() => {
      throw new RangeError('init["status"] must be in the range of 200 to 599, inclusive.');
    });
    await expect(fetchBytes('https://example.com/', { lookup: publicLookup, request })).rejects.toSatisfy(
      (err: unknown) => err instanceof ScrapeError && err.code === 'fetch',
    );
  });
});

