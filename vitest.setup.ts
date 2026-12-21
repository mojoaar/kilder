import { vi } from 'vitest';

// Services read the session through `next/headers`, which has no request scope in vitest.
vi.mock('next/headers', async () => await import('./src/test/cookies'));
