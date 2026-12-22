export type ColumnCount = 1 | 2 | 3 | 4;

export function isColumnCount(value: unknown): value is ColumnCount {
  return value === 1 || value === 2 || value === 3 || value === 4;
}

/** Accepts 1-4, numeric strings, or "list" (1) and falls back when invalid. */
export function parseColumns(value: unknown, fallback: ColumnCount = 2): ColumnCount {
  if (value === 'list' || value === '1') return 1;
  if (value === '2') return 2;
  if (value === '3') return 3;
  if (value === '4') return 4;
  const numeric = typeof value === 'number' ? value : Number.NaN;
  return isColumnCount(numeric) ? numeric : fallback;
}


export const WIDTHS = ['narrow', 'medium', 'wide'] as const;
export type Width = (typeof WIDTHS)[number];

/** Accepts a known width preference and falls back to the site default. */
export function parseWidth(value: unknown, fallback: Width = 'narrow'): Width {
  if (value === 'narrow' || value === 'current') return 'narrow';
  if (value === 'medium' || value === 'wide') return value;
  return fallback;
}
