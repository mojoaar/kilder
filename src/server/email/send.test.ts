import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sendEmail } from './send';
import { latestMail } from '@/test/mail';

vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:crypto')>();
  let call = 0;
  return {
    ...actual,
    randomBytes: (size: number) => {
      call += 1;
      return Buffer.from((0xffffffff - call).toString(16).padStart(size * 2, '0'), 'hex');
    },
  };
});

describe('sendEmail (file transport)', () => {
  const dir = path.resolve(process.env.MAIL_DIR ?? 'tmp/test-mail');
  beforeEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('writes the message as a JSON file', async () => {
    await sendEmail({ to: 'a@example.test', subject: 'Hi', text: 'hello', html: '<p>hello</p>' });
    const mail = latestMail(dir);
    expect(mail.to).toBe('a@example.test');
    expect(mail.subject).toBe('Hi');
    expect(mail.text).toBe('hello');
  });

  it('creates missing mail directories', async () => {
    const nested = mkdtempSync(path.join(tmpdir(), 'kilder-mail-'));
    expect(nested).toBeTruthy();
    await sendEmail({ to: 'b@example.test', subject: 'Nested', text: 'x', html: 'x' });
    expect(latestMail(dir).to).toBe('b@example.test');
  });

  it('prunes older mail files beyond 100 entries while keeping the newest', async () => {
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    try {
      for (let i = 0; i < 105; i++) {
        await sendEmail({ to: `u${i}@example.test`, subject: `Msg ${i}`, text: 'x', html: 'x' });
      }
    } finally {
      nowSpy.mockRestore();
    }
    const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
    expect(files.length).toBeLessThanOrEqual(100);
    expect(latestMail(dir).to).toBe('u104@example.test');
  });
});
