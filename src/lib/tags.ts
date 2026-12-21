/** Normalizes a comma-separated tag list: lowercase, kebab-ish, unique, max 8 tags of 24 chars. */
export function parseTags(input: string): string[] {
  const tags: string[] = [];
  for (const raw of input.split(',')) {
    const tag = raw
      .trim()
      .toLowerCase()
      .replace(/^#+/, '')
      .replace(/[^a-z0-9æøå-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 24);
    if (tag && !tags.includes(tag)) tags.push(tag);
    if (tags.length >= 8) break;
  }
  return tags;
}

export function normalizeTag(input: string): string | null {
  const tags = parseTags(input);
  return tags.length === 1 ? tags[0]! : null;
}
