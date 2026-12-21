/** Display slug for the header brand, e.g. "Kilder Nyheder" -> "kilder-nyheder". */
export function siteSlug(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9æøå]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'kilder';
}
