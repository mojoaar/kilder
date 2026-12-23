import { rmSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDb } from '@/server/db';
import { deleteMedia, isValidMediaKey, readMedia, saveThumbnail } from './store';

vi.mock('sharp', async (importOriginal) => {
  const actual = await importOriginal<typeof import('sharp')>();
  return { default: vi.fn(actual.default) };
});

const sharpMock = vi.mocked(sharp);

const png = async (width = 1200, height = 800) =>
  sharp({ create: { width, height, channels: 3, background: { r: 200, g: 30, b: 30 } } })
    .png()
    .toBuffer();

describe('media store', () => {
  const dir = path.resolve(process.env.MEDIA_DIR ?? 'tmp/test-media');
  beforeEach(() => {
    rmSync(dir, { recursive: true, force: true });
    sharpMock.mockClear();
  });
  afterAll(async () => {
    rmSync(dir, { recursive: true, force: true });
    await closeDb();
  });

  it('resizes an image to a 640px webp thumbnail and reads it back', async () => {
    const bytes = await png();
    const key = await saveThumbnail('11111111-1111-1111-1111-111111111111', 'https://cdn.example/a.png', {
      fetch: async () => ({ bytes, contentType: 'image/png', finalUrl: 'https://cdn.example/a.png' }),
    });
    expect(key).toBe('11111111-1111-1111-1111-111111111111.webp');
    const stored = await readMedia(key!);
    expect(stored).not.toBeNull();
    const meta = await sharp(stored!).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(640);

    await deleteMedia(key!);
    expect(await readMedia(key!)).toBeNull();
  });

  it('does not enlarge small images', async () => {
    const bytes = await png(320, 200);
    const key = await saveThumbnail('22222222-2222-2222-2222-222222222222', 'https://cdn.example/s.png', {
      fetch: async () => ({ bytes, contentType: 'image/png', finalUrl: 'https://cdn.example/s.png' }),
    });
    const meta = await sharp((await readMedia(key!))!).metadata();
    expect(meta.width).toBe(320);
  });

  it('rejects non-image responses', async () => {
    const key = await saveThumbnail('33333333-3333-3333-3333-333333333333', 'https://cdn.example/x', {
      fetch: async () => ({ bytes: Buffer.from('<html>'), contentType: 'text/html', finalUrl: 'https://cdn.example/x' }),
    });
    expect(key).toBeNull();
  });

  it('only accepts uuid webp keys', async () => {
    expect(isValidMediaKey('11111111-1111-1111-1111-111111111111.webp')).toBe(true);
    expect(isValidMediaKey('../secret.webp')).toBe(false);
    expect(isValidMediaKey('foo.png')).toBe(false);
    expect(await readMedia('../secret')).toBeNull();
  });

  it('passes a decoded-pixel cap to sharp when converting thumbnails', async () => {
    const bytes = await png();
    sharpMock.mockClear();
    await saveThumbnail('44444444-4444-4444-4444-444444444444', 'https://cdn.example/a.png', {
      fetch: async () => ({ bytes, contentType: 'image/png', finalUrl: 'https://cdn.example/a.png' }),
    });
    const convertCalls = sharpMock.mock.calls.filter((call) => Buffer.isBuffer(call[0]));
    expect(convertCalls).toHaveLength(1);
    expect(convertCalls[0][1]).toMatchObject({ limitInputPixels: 25_000_000 });
  });

  it('rejects a small over-pixel image without writing any media', async () => {
    // 6000x5000 = 30,000,000 px (> 25M cap), but a solid fill compresses to well under 5MiB.
    const bytes = await png(6000, 5000);
    const key = await saveThumbnail('55555555-5555-5555-5555-555555555555', 'https://cdn.example/huge.png', {
      fetch: async () => ({ bytes, contentType: 'image/png', finalUrl: 'https://cdn.example/huge.png' }),
    });
    expect(key).toBeNull();
    expect(await readMedia('55555555-5555-5555-5555-555555555555.webp')).toBeNull();
  });
});
