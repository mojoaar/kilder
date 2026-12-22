import { createHighlighter, type Highlighter } from 'shiki';

const LANGS = ['bash', 'json', 'http', 'text', 'yaml'] as const;
type Lang = (typeof LANGS)[number];

let highlighterPromise: Promise<Highlighter> | null = null;

function getHighlighter(): Promise<Highlighter> {
  highlighterPromise ??= createHighlighter({
    themes: ['github-light', 'github-dark'],
    langs: [...LANGS],
  });
  return highlighterPromise;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function isSupportedLanguage(lang: string | undefined): lang is Lang {
  return Boolean(lang && (LANGS as readonly string[]).includes(lang));
}

/** Server-rendered highlighted HTML for a code block, or null when the language is unsupported. */
export async function highlightCode(code: string, lang: string | undefined): Promise<string | null> {
  if (!isSupportedLanguage(lang)) return null;
  const highlighter = await getHighlighter();
  return highlighter.codeToHtml(code, {
    lang,
    themes: { light: 'github-light', dark: 'github-dark' },
    defaultColor: false,
  });
}

export { escapeHtml };
