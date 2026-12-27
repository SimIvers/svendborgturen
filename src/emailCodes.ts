import { problemFrom } from './problems'
import { supabase } from './supabase'
import { isTestVersion } from './testVersion'
import type { Problem } from './text'

/** Emails a code, and returns what went wrong. The test version sends nothing. */
export async function sendCode(email: string): Promise<Problem | undefined> {
  if (isTestVersion) return
  const { error } = await supabase.auth.signInWithOtp({ email })
  if (error) return problemFrom(error)
}

/**
 * Signs in with an emailed code, and returns what went wrong.
 * It also signs in someone who already has an account. They go straight to the app.
 */
export async function signInWithCode(email: string, code: string): Promise<Problem | undefined> {
  if (isTestVersion) return signUpWithoutCode(email, code)
  const { error } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' })
  if (error) return problemFrom(error)
}

/**
 * The test version takes any 6 digits, so that the owner can try signing up with made-up emails.
 * This is no way around the code on live: only a database with "Confirm email" turned off lets
 * anyone in like this, and that is only the test version's. See docs/sign-in-settings.md.
 */
async function signUpWithoutCode(email: string, code: string): Promise<Problem | undefined> {
  if (!/^\d{6}$/.test(code)) return 'otp_expired'
  // The next step replaces this password with the one they choose.
  const { data, error } = await supabase.auth.signUp({ email, password: crypto.randomUUID() })
  if (data.session) return
  if (error?.code === 'user_already_exists') return 'test_email_used'
  // With the setting on, the database either waits for a code or fails to send one.
  if (!error || error.code?.startsWith('email_') || error.code === 'over_email_send_rate_limit') {
    return 'test_needs_setting'
  }
  return problemFrom(error)
}
