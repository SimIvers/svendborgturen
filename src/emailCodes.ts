import { humanCheck } from './humanCheck'
import { problemFrom } from './problems'
import { warnIfEmailsFail } from './reporting'
import { supabase } from './supabase'
import type { Problem } from './text'

/**
 * Emails a code, and returns what went wrong. The test version refuses addresses that the owner has not allowed.
 * Signing up and resetting a password send the same email. Everyone gets it, with or without an account,
 * so nobody can use the app to find out who is a member.
 */
export async function sendCode(email: string): Promise<Problem | undefined> {
  const { error } = await supabase.auth.signInWithOtp({ email, options: await humanCheck() })
  if (!error) return
  warnIfEmailsFail(error)
  return problemFrom(error)
}

/**
 * Signs in with an emailed code, and returns what went wrong.
 * It also signs in someone who already has an account. They go straight to the app.
 */
export async function signInWithCode(email: string, code: string, client = supabase): Promise<Problem | undefined> {
  const { error } = await client.auth.verifyOtp({ email, token: code, type: 'email' })
  if (error) return problemFrom(error)
}
