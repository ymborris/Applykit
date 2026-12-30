export type AuthErrorLike = {
  message: string;
  code?: string;
};

export const EMAIL_ALREADY_REGISTERED_MESSAGE = 'email already registered, please log in';

/** Keep signup feedback truthful when Supabase hides an existing-account response. */
export function getSignupMessage(hasSession: boolean, identities?: readonly unknown[]): string {
  if (hasSession) return 'Account created and signed in.';
  if (identities && identities.length === 0) return EMAIL_ALREADY_REGISTERED_MESSAGE;
  return 'If this is a new signup, check your email to confirm your account. If you already have an account, sign in instead.';
}

/** Surface delivery failures instead of leaving users with a generic success message. */
export function getAuthErrorMessage(error: AuthErrorLike): string {
  if (
    error.code === 'user_already_registered'
    || error.code === 'user_already_exists'
    || error.code === 'email_exists'
    || /already registered|already exists/i.test(error.message)
  ) {
    return EMAIL_ALREADY_REGISTERED_MESSAGE;
  }
  if (error.code === 'over_email_send_rate_limit') {
    return 'Supabase’s email sending limit has been reached. Wait for the limit to reset, or configure custom SMTP for production email delivery.';
  }
  if (error.code === 'email_address_not_authorized') {
    return 'Supabase’s built-in email sender only delivers to project team members. Configure custom SMTP to verify this email address.';
  }
  if (error.code === 'email_not_confirmed') {
    return 'Confirm your email before signing in. Use Resend confirmation email if you need a new link.';
  }
  return error.message;
}
