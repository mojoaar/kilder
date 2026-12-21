import { describe, expect, it } from 'vitest';
import { GET } from './route';

function ctx(key: string) {
  return { params: Promise.resolve({ key }) };
}

describe('GET /api/media/[key]', () => {
  it('returns 404 for invalid keys', async () => {
    const res = await GET(new Request('http://localhost/api/media/x'), ctx('../etc/passwd'));
    expect(res.status).toBe(404);
  });
  it('returns 404 for missing media', async () => {
    const res = await GET(
      new Request('http://localhost/api/media/x'),
      ctx('99999999-9999-9999-9999-999999999999.webp'),
    );
    expect(res.status).toBe(404);
  });
});
