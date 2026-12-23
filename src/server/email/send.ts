import { mkdir, readdir, unlink, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { Resend } from 'resend';
import { getEnv } from '../env';
import { getSettings } from '../settings/service';

const MAX_MAIL_FILES = 100;
let lastMailTimestamp = -1;
let mailSequence = 0;

function nextMailFile(timestamp: number): string {
  if (timestamp === lastMailTimestamp) mailSequence += 1;
  else {
    lastMailTimestamp = timestamp;
    mailSequence = 0;
  }
  return `${timestamp}-${String(mailSequence).padStart(4, '0')}-${randomBytes(4).toString('hex')}.json`;
}

async function pruneMailDir(dir: string): Promise<void> {
  const entries = (await readdir(dir)).filter((name) => name.endsWith('.json')).sort();
  const excess = entries.length - MAX_MAIL_FILES;
  if (excess <= 0) return;
  await Promise.all(entries.slice(0, excess).map((name) => unlink(path.join(dir, name)).catch(() => undefined)));
}

export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
};

export async function sendEmail(message: EmailMessage): Promise<void> {
  const env = getEnv();
  let settings: Awaited<ReturnType<typeof getSettings>> | null = null;
  try {
    settings = await getSettings();
  } catch {
    settings = null;
  }
  const transport = settings && settings.emailTransport !== 'auto' ? settings.emailTransport : env.EMAIL_TRANSPORT;
  if (transport === 'file') {
    const dir = path.resolve(env.MAIL_DIR);
    await mkdir(dir, { recursive: true });
    const file = nextMailFile(Date.now());
    await writeFile(path.join(dir, file), JSON.stringify(message, null, 2), 'utf8');
    await pruneMailDir(dir);
    return;
  }
  const apiKey = settings?.resendApiKey || env.RESEND_API_KEY;
  if (!apiKey) throw new Error('RESEND_API_KEY is required for the resend transport');
  const resend = new Resend(apiKey);
  const { error } = await resend.emails.send({
    from: settings?.emailFrom || env.EMAIL_FROM,
    to: message.to,
    subject: message.subject,
    text: message.text,
    html: message.html,
  });
  if (error) throw new Error(`Resend error: ${error.message}`);
}
