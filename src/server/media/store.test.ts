import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb } from '@/server/db';
import { deleteMedia, isValidMediaKey, readMedia, saveThumbnail } from './store';

const png = async (width = 1200, height = 800) =>
  sharp({ create: { width, height, channels: 3, background: { r: 200, g: 30, b: 30 } } })
    .png()
    .toBuffer();

describe('media store', () => {
  const dir = path.resolve(process.env.MEDIA_DIR ?? 'tmp/test-media');
  beforeEach(() => {
    rmSync(dir, { recursive: true, force: true });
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
});
