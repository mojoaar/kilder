import { describe, expect, it } from 'vitest';
import { accessRedirect } from './guard';

describe('accessRedirect', () => {
  it('sends visitors to login', () => {
    expect(accessRedirect(null, 'user')).toBe('/login');
    expect(accessRedirect(null, 'admin')).toBe('/login');
  });
  it('sends users away from admin pages', () => {
    expect(accessRedirect({ role: 'user' }, 'user')).toBeNull();
    expect(accessRedirect({ role: 'user' }, 'admin')).toBe('/');
  });
  it('lets admins everywhere', () => {
    expect(accessRedirect({ role: 'admin' }, 'admin')).toBeNull();
  });
  it('treats unknown roles as plain users', () => {
    expect(accessRedirect({ role: 'weird' }, 'admin')).toBe('/');
  });
});
