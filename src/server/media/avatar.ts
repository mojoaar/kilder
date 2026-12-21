import { createHash } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { getEnv } from '../env';

export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

function avatarDir(): string {
  return path.join(path.resolve(getEnv().MEDIA_DIR), 'avatars');
}

function avatarFile(userId: string): string {
  return `${createHash('sha256').update(userId).digest('hex')}.webp`;
}

export async function saveAvatar(userId: string, input: Buffer): Promise<boolean> {
  if (input.byteLength === 0 || input.byteLength > MAX_AVATAR_BYTES) return false;
  try {
    const webp = await sharp(input)
      .rotate()
      .resize({ width: 256, height: 256, fit: 'cover' })
      .webp({ quality: 82 })
      .toBuffer();
    await mkdir(avatarDir(), { recursive: true });
    await writeFile(path.join(avatarDir(), avatarFile(userId)), webp);
    return true;
  } catch {
    return false;
  }
}

export async function readAvatar(userId: string): Promise<Buffer | null> {
  try {
    return await readFile(path.join(avatarDir(), avatarFile(userId)));
  } catch {
    return null;
  }
}

export async function deleteAvatar(userId: string): Promise<void> {
  try {
    await unlink(path.join(avatarDir(), avatarFile(userId)));
  } catch {
    // already gone
  }
}
