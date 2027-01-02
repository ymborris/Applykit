import { describe, expect, it } from 'vitest';
import { EMAIL_ALREADY_REGISTERED_MESSAGE, getAuthErrorMessage, getSignupMessage } from '@/lib/auth-feedback';

describe('authentication feedback', () => {
  it('uses the exact registered-email notification for an existing-account response', () => {
    expect(getSignupMessage(false, [])).toBe(EMAIL_ALREADY_REGISTERED_MESSAGE);
    expect(getSignupMessage(false, [])).toBe('email already registered, please log in');
  });

  it('keeps the normal pending-signup and signed-in messages distinct', () => {
    expect(getSignupMessage(false, [{}])).toContain('check your email');
    expect(getSignupMessage(true, [{}])).toBe('Account created and signed in.');
  });

  it('explains Supabase email delivery failures', () => {
    expect(getAuthErrorMessage({ message: 'rate limited', code: 'over_email_send_rate_limit' })).toContain('email sending limit');
    expect(getAuthErrorMessage({ message: 'not authorized', code: 'email_address_not_authorized' })).toContain('custom SMTP');
    expect(getAuthErrorMessage({ message: 'Confirm your email', code: 'email_not_confirmed' })).toContain('Resend confirmation email');
    expect(getAuthErrorMessage({ message: 'Invalid login credentials' })).toBe('Invalid login credentials');
    expect(getAuthErrorMessage({ message: 'User already registered', code: 'user_already_registered' })).toBe(EMAIL_ALREADY_REGISTERED_MESSAGE);
    expect(getAuthErrorMessage({ message: 'User already exists', code: 'user_already_exists' })).toBe(EMAIL_ALREADY_REGISTERED_MESSAGE);
    expect(getAuthErrorMessage({ message: 'Email already exists', code: 'email_exists' })).toBe(EMAIL_ALREADY_REGISTERED_MESSAGE);
    expect(getAuthErrorMessage({ message: 'User already registered' })).toBe(EMAIL_ALREADY_REGISTERED_MESSAGE);
  });
});
