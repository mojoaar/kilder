import { afterAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { deleteAvatar, readAvatar, saveAvatar } from './avatar';

describe('avatars', () => {
  afterAll(async () => {
    await deleteAvatar('avatar-user');
  });

  it('stores an uploaded image as a square webp and deletes it', async () => {
    const png = await sharp({
      create: { width: 40, height: 60, channels: 3, background: '#336699' },
    })
      .png()
      .toBuffer();
    expect(await saveAvatar('avatar-user', png)).toBe(true);
    const stored = await readAvatar('avatar-user');
    expect(stored).not.toBeNull();
    const meta = await sharp(stored!).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(256);
    expect(meta.height).toBe(256);
    await deleteAvatar('avatar-user');
    expect(await readAvatar('avatar-user')).toBeNull();
  });

  it('rejects empty and non-image input', async () => {
    expect(await saveAvatar('avatar-bad', Buffer.alloc(0))).toBe(false);
    expect(await saveAvatar('avatar-bad', Buffer.from('not an image'))).toBe(false);
  });
});
