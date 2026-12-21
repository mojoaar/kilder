import { describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret, isEncryptedSecret } from './crypto';

const SECRET = 'a-very-long-secret-for-tests-0123456789';

describe('secret encryption', () => {
  it('round-trips and never stores the plaintext', () => {
    const encrypted = encryptSecret('re_live_key_123', SECRET);
    expect(isEncryptedSecret(encrypted)).toBe(true);
    expect(encrypted).not.toContain('re_live_key_123');
    expect(decryptSecret(encrypted, SECRET)).toBe('re_live_key_123');
  });

  it('fails on tampering or the wrong secret', () => {
    const encrypted = encryptSecret('re_live_key_123', SECRET);
    expect(() => decryptSecret(encrypted, 'another-secret-another-secret-000')).toThrow();
    const tampered = encrypted.slice(0, -2) + (encrypted.endsWith('AA') ? 'BB' : 'AA');
    expect(() => decryptSecret(tampered, SECRET)).toThrow();
  });

  it('returns legacy plaintext unchanged', () => {
    expect(decryptSecret('re_legacy', SECRET)).toBe('re_legacy');
    expect(isEncryptedSecret('re_legacy')).toBe(false);
  });
});
