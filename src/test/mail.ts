import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

export type MailMessage = { to: string; subject: string; text: string; html: string };

/** Reads the most recently written file from the file mail transport. */
export function latestMail(dir = process.env.MAIL_DIR ?? 'tmp/test-mail'): MailMessage & { file: string } {
  const files = readdirSync(dir)
    .filter((name) => name.endsWith('.json') && !name.startsWith('.'))
    .sort();
  const file = files.at(-1);
  if (!file) throw new Error(`no mail in ${dir}`);
  return { ...(JSON.parse(readFileSync(path.join(dir, file), 'utf8')) as MailMessage), file };
}

export function allMail(dir = process.env.MAIL_DIR ?? 'tmp/test-mail'): (MailMessage & { file: string })[] {
  return readdirSync(dir)
    .filter((name) => name.endsWith('.json') && !name.startsWith('.'))
    .sort()
    .map((file) => ({
      ...(JSON.parse(readFileSync(path.join(dir, file), 'utf8')) as MailMessage),
      file,
    }));
}

export function emptyMailDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'kilder-mail-'));
  return dir;
}

export function clearMailDir(dir: string): void {
  rmSync(dir, { recursive: true, force: true });
}

/** Extracts the first absolute URL containing `needle` from a mail body. */
export function mailUrl(mail: Pick<MailMessage, 'text'>, needle: string): string {
  const match = mail.text.match(new RegExp(`https?://\\S*${needle}\\S*`));
  if (!match) throw new Error(`no url containing ${needle} in mail: ${mail.text}`);
  return match[0];
}
