import { describe, expect, it } from 'vitest';
import { renderResetEmail, renderVerificationEmail } from './templates';

describe('email templates', () => {
  it('renders the verification email in Danish', async () => {
    const mail = await renderVerificationEmail(
      'da',
      'https://kilder.test/api/auth/verify-email?token=abc&x=1',
    );
    expect(mail.subject).toMatch(/bekræft/i);
    expect(mail.text).toContain('https://kilder.test/api/auth/verify-email?token=abc&x=1');
    expect(mail.html).toContain('token=abc&amp;x=1');
    expect(mail.html).not.toContain('token=abc&x=1');
  });

  it('renders the reset email in English', async () => {
    const mail = await renderResetEmail('en', 'https://kilder.test/reset?token=t');
    expect(mail.subject).toMatch(/reset/i);
    expect(mail.text).toContain('https://kilder.test/reset?token=t');
  });
});
