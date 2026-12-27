export interface Settings {
  SUPABASE_URL: string
  SUPABASE_PUBLISHABLE_KEY: string
  /** The three below are secret settings at Cloudflare. They are missing until a release has made them. */
  SENDER_KEY?: string
  PUSH_PUBLIC_KEY?: string
  PUSH_PRIVATE_KEY?: string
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
