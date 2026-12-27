// The small program that runs next to the app at Cloudflare. It shows no pages: Cloudflare serves the app's files itself.

interface Settings {
  SUPABASE_URL: string
  SUPABASE_PUBLISHABLE_KEY: string
}

export default {
  /** Runs at the times set in wrangler.jsonc. Supabase pauses a free database that nobody uses for a week. */
  async scheduled(_event: unknown, settings: Settings) {
    const answer = await fetch(`${settings.SUPABASE_URL}/rest/v1/rpc/stay_awake`, {
      method: 'POST',
      headers: { apikey: settings.SUPABASE_PUBLISHABLE_KEY },
    })
    if (!answer.ok) throw new Error(`The database did not answer as expected: ${answer.status}`)
  },
}
