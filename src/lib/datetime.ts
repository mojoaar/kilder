/** ISO-style date plus 24-hour clock in UTC: `YYYY-MM-DD HH:mm`. */
export function formatDateTime(input: Date | string): string {
  const date = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 16).replace('T', ' ');
}

/** Full ISO 8601 timestamp in UTC, e.g. `2026-12-21T14:05:00.000Z`. */
export function toIsoDate(input: Date | string): string {
  const date = typeof input === 'string' ? new Date(input) : input;
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}
