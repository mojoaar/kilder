import { TURNSTILE_ORIGIN } from '../../lib/turnstile';

const SITEVERIFY_URL = `${TURNSTILE_ORIGIN}/turnstile/v0/siteverify`;
const VERIFY_TIMEOUT_MS = 10_000;

/** Verifies a Turnstile token; any network or Cloudflare error fails closed. */
export async function verifyTurnstile(input: {
  secret: string;
  token: string;
  remoteIp?: string;
}): Promise<boolean> {
  if (!input.secret || !input.token) return false;
  try {
    const body = new URLSearchParams({ secret: input.secret, response: input.token });
    if (input.remoteIp) body.set('remoteip', input.remoteIp);
    const res = await fetch(SITEVERIFY_URL, {
      method: 'POST',
      body,
      signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { success?: unknown };
    return data?.success === true;
  } catch {
    return false;
  }
}
