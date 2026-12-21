import { mkdir, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { Resend } from 'resend';
import { getEnv } from '../env';

export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
};

export async function sendEmail(message: EmailMessage): Promise<void> {
  const env = getEnv();
  if (env.EMAIL_TRANSPORT === 'file') {
    const dir = path.resolve(env.MAIL_DIR);
    await mkdir(dir, { recursive: true });
    const file = `${Date.now()}-${randomBytes(4).toString('hex')}.json`;
    await writeFile(path.join(dir, file), JSON.stringify(message, null, 2), 'utf8');
    return;
  }
  if (!env.RESEND_API_KEY) throw new Error('RESEND_API_KEY is required for the resend transport');
  const resend = new Resend(env.RESEND_API_KEY);
  const { error } = await resend.emails.send({
    from: env.EMAIL_FROM,
    to: message.to,
    subject: message.subject,
    text: message.text,
    html: message.html,
  });
  if (error) throw new Error(`Resend error: ${error.message}`);
}
