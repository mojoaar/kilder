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

export async function renderFailureAlertEmail(
  locale: Locale,
  info: { sourceName: string; error: string; at: Date; adminUrl: string },
): Promise<RenderedEmail> {
  const when = info.at.toISOString().slice(0, 16).replace('T', ' ');
  const vars = { sourceName: info.sourceName, error: info.error, when };
  const [subject, body, action, ignore] = await Promise.all([
    translate(locale, 'emails.failure.subject', vars),
    translate(locale, 'emails.failure.body', vars),
    translate(locale, 'emails.failure.action'),
    translate(locale, 'emails.failure.ignore'),
  ]);
  const text = `${body}\n\n${info.adminUrl}\n\n${ignore}\n`;
  const html = [
    '<div style="font-family:ui-monospace,monospace;line-height:1.5;color:#111">',
    `<p>${escapeHtml(body)}</p>`,
    `<p><a href="${escapeHtml(info.adminUrl)}">${escapeHtml(action)}</a></p>`,
    `<p style="color:#666;font-size:12px;word-break:break-all">${escapeHtml(info.adminUrl)}</p>`,
    `<p style="color:#666;font-size:12px">${escapeHtml(ignore)}</p>`,
    '</div>',
  ].join('');
  return { subject, text, html };
}
