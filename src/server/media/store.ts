import { access, mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { getEnv } from '../env';
import { fetchBytes } from '../sources/fetch';

export const MEDIA_KEY_PATTERN = /^[0-9a-f-]{36}\.webp$/;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_IMAGE_PIXELS = 25_000_000;

function mediaDir(): string {
  return path.resolve(getEnv().MEDIA_DIR);
}

export function isValidMediaKey(key: string): boolean {
  return MEDIA_KEY_PATTERN.test(key);
}

export type ThumbnailFetcher = typeof fetchBytes;

/** Downloads an image, converts it to a 640px WebP and stores it under the item id. */
export async function saveThumbnail(
  itemId: string,
  imageUrl: string,
  opts: { fetch?: ThumbnailFetcher } = {},
): Promise<string | null> {
  try {
    const res = await (opts.fetch ?? fetchBytes)(imageUrl, { maxBytes: MAX_IMAGE_BYTES });
    if (!res.contentType.toLowerCase().startsWith('image/')) return null;
    const webp = await sharp(res.bytes, { limitInputPixels: MAX_IMAGE_PIXELS })
      .rotate()
      .resize({ width: 640, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
    const key = `${itemId}.webp`;
    const dir = mediaDir();
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, key), webp);
    return key;
  } catch {
    return null;
  }
}

export async function readMedia(key: string): Promise<Buffer | null> {
  if (!isValidMediaKey(key)) return null;
  try {
    return await readFile(path.join(mediaDir(), key));
  } catch {
    return null;
  }
}

export async function mediaExists(key: string): Promise<boolean> {
  if (!isValidMediaKey(key)) return false;
  try {
    await access(path.join(mediaDir(), key));
    return true;
  } catch {
    return false;
  }
}

export async function deleteMedia(key: string): Promise<void> {
  if (!isValidMediaKey(key)) return;
  try {
    await unlink(path.join(mediaDir(), key));
  } catch {
    // already gone
  }
}
