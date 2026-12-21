import { translate } from '../../i18n/messages';
import type { Locale } from '../../i18n/routing';

export type RenderedEmail = { subject: string; text: string; html: string };

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

async function render(
  prefix: 'emails.verify' | 'emails.reset',
  locale: Locale,
  url: string,
): Promise<RenderedEmail> {
  const [subject, body, action, ignore] = await Promise.all([
    translate(locale, `${prefix}.subject`),
    translate(locale, `${prefix}.body`),
    translate(locale, `${prefix}.action`),
    translate(locale, `${prefix}.ignore`),
  ]);
  const text = `${body}\n\n${url}\n\n${ignore}\n`;
  const html = [
    '<div style="font-family:ui-monospace,monospace;line-height:1.5;color:#111">',
    `<p>${escapeHtml(body)}</p>`,
    `<p><a href="${escapeHtml(url)}">${escapeHtml(action)}</a></p>`,
    `<p style="color:#666;font-size:12px;word-break:break-all">${escapeHtml(url)}</p>`,
    `<p style="color:#666;font-size:12px">${escapeHtml(ignore)}</p>`,
    '</div>',
  ].join('');
  return { subject, text, html };
}

export function renderVerificationEmail(locale: Locale, url: string): Promise<RenderedEmail> {
  return render('emails.verify', locale, url);
}

export function renderResetEmail(locale: Locale, url: string): Promise<RenderedEmail> {
  return render('emails.reset', locale, url);
}
