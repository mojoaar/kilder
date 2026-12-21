function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** ISO-style date plus 24-hour clock in the runtime's local timezone: `YYYY-MM-DD HH:mm`. */
export function formatDateTime(input: Date | string): string {
  const date = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Full ISO 8601 timestamp in UTC, e.g. `2026-12-21T14:05:00.000Z`. */
export function toIsoDate(input: Date | string): string {
  const date = typeof input === 'string' ? new Date(input) : input;
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}
