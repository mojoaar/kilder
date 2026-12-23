import { afterAll, describe, expect, it, vi } from 'vitest';
import { createServer, Agent } from 'node:https';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { deliverPush, type PushTransport } from './delivery';

// Self-signed cert for the local hostile HTTPS server (SAN: localhost, 127.0.0.1).
// Generated once and embedded so tests never need openssl or a live CA.
const TEST_KEY = `-----BEGIN PRIVATE KEY-----
MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQCYabq5Zx31uQCs
rwhh3YCqDMUSmRfzsYaEYmBoGT7fVGqMDlrPWW7pN6i2L8DtQSuZzIl4N7DmrlOT
/ZuAK9CG+hODEx8KUxB8bDspWJSxY4GY10JzsU/O0BYGwlAP7SbX7GLVs7kqafhB
3PgbN+dItzE7ALV53ebxN/0dcOoSqrs0+nxe62kzt3ZRekFMyDnvztcfixLKn9e/
8KFk10UJPhwNk53/lNMMyp7uSqNx/3oQ56Im/edF6aAHg17R5R4FHpU/n2i/qKxN
JotxJ3sr4zsSVOtKMYAWUAlhAIuZZgUtPYw87silDUe/5LXGlf5i5CrzguF//ypJ
BXyZGBObAgMBAAECggEAGbx8ydLmRbh0KzSxMylekRhv7LiKSV24S8F66wkcS0Tr
avP/lJTS/DGoXP9KUiXXkXRu4CxzRDi6pzpDWEzNvQUcZ11CuBEXrxLtmIk7LosR
drgeof+WbONJXOHR+CaBESP6+oALK+TSBXklMh9qACbi+sYfXtFALopYRPDsrbMB
DB6aAU3L01n0tXBjNTz8WNqPvgj1Bc++Po8Z5gL5+ZlEXe8gPl8YmGv7PWNobqMI
hma7zOGW/NP8gKgpVhNUz7KHClUgJddsZ3Ic3jn1QNHwVbRuCOC9dBC33VI0HaFm
dOMqhsNfs568ACBzYPxFdstCOWmUBxcq/wM2QNhxyQKBgQDHbKhpAfYXzxCCH+11
k9kY41fATnLuXzeCMiyd8AyZDbgTiNL/ERj0zcGTWytKrCdHxv6bJtfMQbhqZS3Z
ecv3FLL51KGhOz3cIq0LpDE63CuM0AGrgEq1djARfAgzvHWgS+64HkMUnhG168VQ
+gyt4vvioEMerf4arjR6yOMrKQKBgQDDptUTAboPYU2OM//1nPZDfFaBFkTAsACA
QAUHiVwV3CZYTJj3isjsrkSbz6tZ4dYKlSfRHxd0Mg3DJWyehM9rLjNOyC2kSWFn
aWVJD3YeYW7O/SDt+9PWiCe+G4n6S10ME/FlmqdX73g35xqymKhNVypKsT4V1Cmc
YyRw9DJlIwKBgBfuwVNAygDXd7q2DDBVGvOyrOBGSeKziJzWWqZlnY1sqQ+nFvNH
YQBYBQgjI9HlUR17EykZg0JfDLuwAs2boU+4qzXyP6dyzZyyiKPiA4p1y8AtYlXr
oouecGxYvz8+ObuQAUkVUKWTxrpXXim2qHjhyarL4uI2rU0UZPXrT9/pAoGBAI+k
yQMvXV81XS9uVhoJp3RcsVYM92VQ0s1WM1sZKhaSj0R82EHGD0ZVm+GZUoCnIfKb
F6SdYybYKOqBa4HmmDJktR6+MWRQy8aUxtwhEeO0PRqTFb4kCZ+UTzlwFplBA4t+
iNjD9uDE3EqOzjcZhVdjC5XTE3YLUpGS6IpVfzppAoGAe2RNjhTxQjMwQkogo/4Q
YQW87AQRnkg5qB/NLlPO/Umk616NSjYPufhhrogqxn/UTuy+YQIfFayB+kEA0m1g
LFXHPrtM5hIsqFria5klA99Z2d55RRc42EkveOokylZhFPIaVo10W5yeuioj4xZa
owPayQOwrKIGjiUQrTENZIM=
-----END PRIVATE KEY-----
`;

const TEST_CERT = `-----BEGIN CERTIFICATE-----
MIIDBDCCAeygAwIBAgIUZIlQ1ZtLonbzCGtbRhMxmxuAoWIwDQYJKoZIhvcNAQEL
BQAwFDESMBAGA1UEAwwJbG9jYWxob3N0MB4XDTI2MTIyMzEyMzIwM1oXDTM2MTIy
MDEyMzIwM1owFDESMBAGA1UEAwwJbG9jYWxob3N0MIIBIjANBgkqhkiG9w0BAQEF
AAOCAQ8AMIIBCgKCAQEAmGm6uWcd9bkArK8IYd2AqgzFEpkX87GGhGJgaBk+31Rq
jA5az1lu6Teoti/A7UErmcyJeDew5q5Tk/2bgCvQhvoTgxMfClMQfGw7KViUsWOB
mNdCc7FPztAWBsJQD+0m1+xi1bO5Kmn4Qdz4GzfnSLcxOwC1ed3m8Tf9HXDqEqq7
NPp8XutpM7d2UXpBTMg5787XH4sSyp/Xv/ChZNdFCT4cDZOd/5TTDMqe7kqjcf96
EOeiJv3nRemgB4Ne0eUeBR6VP59ov6isTSaLcSd7K+M7ElTrSjGAFlAJYQCLmWYF
LT2MPO7IpQ1Hv+S1xpX+YuQq84Lhf/8qSQV8mRgTmwIDAQABo04wTDAdBgNVHQ4E
FgQUvn7VROYyrqsrfaxKo/1vJm4zlSYwDwYDVR0TAQH/BAUwAwEB/zAaBgNVHREE
EzARgglsb2NhbGhvc3SHBH8AAAEwDQYJKoZIhvcNAQELBQADggEBAF6BukkuFnLp
OAq5UWth2ydwYRud4yFs9DwzsNNZT/LtrsjqIIT5/vtGpzsXtxCtx3E+PX4k+qEf
dvHKRjvZ6zhxQlzCsE/v+3qau+8fHxvE0D/eTymxUww/pBYjJF4AKVwIqVLRF/+9
WKXqxZI7mugAwNaezkO/5z3Tj5yrwA4wSO5Ofhjpw1YCXFLiaIJZmWSTr0k9fSgm
qzKPaw/8TmsfgFQkSjtM/KfYn7ZJ7DURujLU7aW/l8IwdA8racSMf4URRNmekSLD
Knk5kHIX5JLxYDg7GPjtEbtu71Y4FZflHd5HzH2XRu6Z97Y7eORDhHg9XcepKn1H
tqYaSTUfkBo=
-----END CERTIFICATE-----
`;

function makeKeys(): { p256dh: string; auth: string } {
  const { publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = publicKey.export({ format: 'jwk' }) as { x: string; y: string };
  const point = Buffer.concat([
    Buffer.from([0x04]),
    Buffer.from(jwk.x, 'base64url'),
    Buffer.from(jwk.y, 'base64url'),
  ]);
  return { p256dh: point.toString('base64url'), auth: randomBytes(16).toString('base64url') };
}

function trustAgent() {
  return new Agent({ ca: TEST_CERT });
}

async function listen(server: ReturnType<typeof createServer>): Promise<number> {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return (server.address() as AddressInfo).port;
}

function close(server: ReturnType<typeof createServer>): Promise<void> {
  return new Promise((resolve) => {
    server.closeAllConnections();
    server.close(() => resolve());
  });
}

const servers: ReturnType<typeof createServer>[] = [];

afterAll(async () => {
  await Promise.all(servers.map(close));
});

describe('deliverPush', () => {
  it('delivers to a valid endpoint and returns the normalized result', async () => {
    const server = createServer({ key: TEST_KEY, cert: TEST_CERT }, (_req, res) => {
      res.writeHead(201, { 'content-type': 'text/plain' });
      res.end('created');
    });
    servers.push(server);
    const port = await listen(server);
    const result = await deliverPush(
      { endpoint: `https://localhost:${port}/push`, keys: makeKeys() },
      JSON.stringify({ title: 'Hi', body: 'Body', url: '/' }),
      { resolve: async () => ['127.0.0.1'], agent: trustAgent(), timeoutMs: 2000 },
    );
    expect(result.statusCode).toBe(201);
    expect(result.body).toBe('created');
    expect(result.headers['content-type']).toBe('text/plain');
  });

  it('aborts and destroys a request whose response headers never arrive', async () => {
    let markClosed!: () => void;
    const closed = new Promise<void>((resolve) => {
      markClosed = resolve;
    });
    const server = createServer({ key: TEST_KEY, cert: TEST_CERT }, (req) => {
      req.socket.on('close', markClosed);
    });
    servers.push(server);
    const port = await listen(server);
    const start = Date.now();
    await expect(
      deliverPush(
        { endpoint: `https://localhost:${port}/push`, keys: makeKeys() },
        JSON.stringify({ title: 'Hi', body: 'Body', url: '/' }),
        { resolve: async () => ['127.0.0.1'], agent: trustAgent(), timeoutMs: 150 },
      ),
    ).rejects.toMatchObject({ name: 'PushTimeoutError' });
    expect(Date.now() - start).toBeLessThan(2000);
    await closed;
  });

  it('aborts and destroys a request that endlessly streams a body', async () => {
    let markClosed!: () => void;
    const closed = new Promise<void>((resolve) => {
      markClosed = resolve;
    });
    const server = createServer({ key: TEST_KEY, cert: TEST_CERT }, (req, res) => {
      res.writeHead(200);
      const timer = setInterval(() => res.write('x'), 5);
      req.socket.on('close', () => {
        clearInterval(timer);
        markClosed();
      });
    });
    servers.push(server);
    const port = await listen(server);
    await expect(
      deliverPush(
        { endpoint: `https://localhost:${port}/push`, keys: makeKeys() },
        JSON.stringify({ title: 'Hi', body: 'Body', url: '/' }),
        { resolve: async () => ['127.0.0.1'], agent: trustAgent(), timeoutMs: 150 },
      ),
    ).rejects.toMatchObject({ name: 'PushTimeoutError' });
    await closed;
  });

  it('rejects a response larger than the cap and closes the socket', async () => {
    let markClosed!: () => void;
    const closed = new Promise<void>((resolve) => {
      markClosed = resolve;
    });
    const server = createServer({ key: TEST_KEY, cert: TEST_CERT }, (req, res) => {
      res.writeHead(200);
      res.write(Buffer.alloc(256 * 1024, 'a'));
      // never end(): the client must destroy early, not read the whole body.
      req.socket.on('close', markClosed);
    });
    servers.push(server);
    const port = await listen(server);
    await expect(
      deliverPush(
        { endpoint: `https://localhost:${port}/push`, keys: makeKeys() },
        JSON.stringify({ title: 'Hi', body: 'Body', url: '/' }),
        { resolve: async () => ['127.0.0.1'], agent: trustAgent(), timeoutMs: 2000 },
      ),
    ).rejects.toMatchObject({ name: 'PushResponseTooLarge' });
    await closed;
  });

  it('rejects an oversized response even when the server ends cleanly', async () => {
    let markClosed!: () => void;
    const closed = new Promise<void>((resolve) => {
      markClosed = resolve;
    });
    const server = createServer({ key: TEST_KEY, cert: TEST_CERT }, (req, res) => {
      res.writeHead(200);
      // Oversized body followed immediately by a clean FIN: the overflow chunk and
      // `end` arrive close together, so a destroy-only rejection could resolve success.
      res.end(Buffer.alloc(128 * 1024, 'a'));
      req.socket.on('close', markClosed);
    });
    servers.push(server);
    const port = await listen(server);
    await expect(
      deliverPush(
        { endpoint: `https://localhost:${port}/push`, keys: makeKeys() },
        JSON.stringify({ title: 'Hi', body: 'Body', url: '/' }),
        { resolve: async () => ['127.0.0.1'], agent: trustAgent(), timeoutMs: 2000 },
      ),
    ).rejects.toMatchObject({ name: 'PushResponseTooLarge' });
    await closed;
  });

  it('blocks delivery when the endpoint re-resolves to a private address', async () => {
    const requestSpy = vi.fn();
    await expect(
      deliverPush(
        { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: makeKeys() },
        JSON.stringify({ title: 'Hi', body: 'Body', url: '/' }),
        { lookup: async () => [{ address: '10.0.0.5' }], request: requestSpy },
      ),
    ).rejects.toThrow(/private/i);
    expect(requestSpy).not.toHaveBeenCalled();
  });

  it('fails without a request when the delivery DNS lookup fails', async () => {
    const requestSpy = vi.fn();
    await expect(
      deliverPush(
        { endpoint: 'https://push.example/abc', keys: makeKeys() },
        JSON.stringify({ title: 'Hi', body: 'Body', url: '/' }),
        {
          lookup: async () => {
            throw new Error('ENOTFOUND');
          },
          request: requestSpy,
        },
      ),
    ).rejects.toThrow(/DNS lookup failed/);
    expect(requestSpy).not.toHaveBeenCalled();
  });

  it('pins the request to only the addresses validated at delivery', async () => {
    const requestSpy = vi.fn<PushTransport>(async () => ({ statusCode: 201, body: '', headers: {} }));
    const addresses = ['142.250.74.106', '2001:4860:4860::8888'];
    await deliverPush(
      { endpoint: 'https://push.example/abc', keys: makeKeys() },
      JSON.stringify({ title: 'Hi', body: 'Body', url: '/' }),
      { resolve: async () => addresses, request: requestSpy },
    );
    expect(requestSpy).toHaveBeenCalledTimes(1);
    expect(requestSpy.mock.calls[0]![0].addresses).toEqual(addresses);
    expect(requestSpy.mock.calls[0]![0].url.hostname).toBe('push.example');
  });

  it('surfaces a non-2xx status with its statusCode for 404/410 handling', async () => {
    const server = createServer({ key: TEST_KEY, cert: TEST_CERT }, (_req, res) => {
      res.writeHead(410);
      res.end('gone');
    });
    servers.push(server);
    const port = await listen(server);
    await expect(
      deliverPush(
        { endpoint: `https://localhost:${port}/push`, keys: makeKeys() },
        JSON.stringify({ title: 'Hi', body: 'Body', url: '/' }),
        { resolve: async () => ['127.0.0.1'], agent: trustAgent(), timeoutMs: 2000 },
      ),
    ).rejects.toMatchObject({ statusCode: 410 });
  });

  it('does not follow redirects', async () => {
    const server = createServer({ key: TEST_KEY, cert: TEST_CERT }, (_req, res) => {
      res.writeHead(302, { location: 'https://elsewhere.example/other' });
      res.end();
    });
    servers.push(server);
    const port = await listen(server);
    await expect(
      deliverPush(
        { endpoint: `https://localhost:${port}/push`, keys: makeKeys() },
        JSON.stringify({ title: 'Hi', body: 'Body', url: '/' }),
        { resolve: async () => ['127.0.0.1'], agent: trustAgent(), timeoutMs: 2000 },
      ),
    ).rejects.toMatchObject({ statusCode: 302 });
  });
});
