export interface Settings {
  SUPABASE_URL: string
  SUPABASE_PUBLISHABLE_KEY: string
  /** "test" or "live". */
  VERSION?: string
  /** The commit that is running. */
  RELEASE?: string
  /** Where Sentry takes reports. Missing until the owner has added it, see docs/warnings.md. */
  SENTRY_DSN?: string
  /** Where members open the app. */
  APP_ADDRESS?: string
  /** These three are secret settings at Cloudflare. They are missing until a release has made them. */
  SENDER_KEY?: string
  PUSH_PUBLIC_KEY?: string
  PUSH_PRIVATE_KEY?: string
  /** The three below are secret settings too. They are missing until the owner has added them, see docs/emails.md. */
  BREVO_API_KEY?: string
  /** Shows that a call comes from Supabase. */
  EMAIL_HOOK_SECRET?: string
  /** The only addresses that the test version may email. Live doesn't use it. */
  ALLOWED_EMAILS?: string
  /** Opens the totals for the owner's dashboard. Also a secret setting, see docs/statistics.md. */
  FIGURES_KEY?: string
  /** Lets the program add issues at GitHub, for what members write to us. Also a secret setting, see docs/feedback.md. */
  FEEDBACK_TOKEN?: string
}

/** Calls one of the database's operations without signing in. */
export async function callDatabase(settings: Settings, operation: string, values: object = {}) {
  const answer = await fetch(`${settings.SUPABASE_URL}/rest/v1/rpc/${operation}`, {
    method: 'POST',
    headers: { apikey: settings.SUPABASE_PUBLISHABLE_KEY, 'content-type': 'application/json' },
    body: JSON.stringify(values),
  })
  if (!answer.ok) throw new Error(`The database did not answer ${operation} as expected: ${answer.status}`)
  return answer.status === 204 ? undefined : answer.json()
}
