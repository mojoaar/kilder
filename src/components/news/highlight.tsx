export type HighlightPart = { text: string; match: boolean };

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Splits text into plain and matched parts for the query tokens (case-insensitive, no HTML). */
export function highlightParts(text: string, query?: string): HighlightPart[] {
  const tokens = (query ?? '')
    .trim()
    .split(/\s+/)
    .filter((token) => token.length >= 2)
    .slice(0, 12);
  if (tokens.length === 0) return [{ text, match: false }];
  const pattern = new RegExp(`(${tokens.map(escapeRegExp).join('|')})`, 'gi');
  const lower = new Set(tokens.map((token) => token.toLowerCase()));
  return text
    .split(pattern)
    .filter((part) => part.length > 0)
    .map((part) => ({ text: part, match: lower.has(part.toLowerCase()) }));
}

export function HighlightedText({ text, query }: { text: string; query?: string }) {
  return (
    <>
      {highlightParts(text, query).map((part, index) =>
        part.match ? (
          <mark key={index} className="rounded bg-accent/20 px-0.5 text-text">
            {part.text}
          </mark>
        ) : (
          <span key={index}>{part.text}</span>
        ),
      )}
    </>
  );
}
