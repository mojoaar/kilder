export const TOKEN_PREFIX = 'kilder_pat_';
export const SCOPES = ['read:me', 'read:sources', 'read:items', 'write:subscriptions'] as const;
export type Scope = (typeof SCOPES)[number];
