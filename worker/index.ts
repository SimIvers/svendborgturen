// The small program that runs next to the app at Cloudflare. It shows no pages: Cloudflare serves the app's files itself.
import { callDatabase, type Settings } from './database'
import { sendNotifications } from './notifications'

const everyMinute = '* * * * *'

export default {
  /** Runs at the times set in wrangler.jsonc, and is told which of them it is. */
  async scheduled({ cron }: { cron: string }, settings: Settings) {
    if (cron === everyMinute) await sendNotifications(settings)
    // Supabase pauses a free database that nobody uses for a week.
    else await callDatabase(settings, 'stay_awake')
  },
}
