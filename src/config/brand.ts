/** The only place the product name is written. */
export const brand = {
  get name(): string {
    return process.env.APP_NAME || 'Kilder';
  },
  get slug(): string {
    return process.env.APP_SLUG || 'kilder';
  },
} as const;
