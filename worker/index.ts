// The small program that runs next to the app at Cloudflare. Cloudflare serves the app's files itself.
import { giveSignOfLife, isWarning, minutesBetweenSigns, reportCrash, warn, type Reporter } from '../src/errorReports'
import { callDatabase, type Settings } from './database'
import { NotEmailed, sendCodeEmail, tellAboutNewMembers, warnUnusedAccounts } from './emails'
import { passOnFeedback } from './feedback'
import { giveFigures } from './figures'
import { NotDelivered, sendNotifications } from './notifications'

const everyMinute = '* * * * *'
/** The one of the four daily runs that is at night in Denmark: 2:17 in winter and 3:17 in summer. */
const nightHour = 1

export default {
  /** Answers the only three addresses that are not files of the app. */
  async fetch(request: Request, settings: Settings): Promise<Response> {
    const asked = `${request.method} ${new URL(request.url).pathname}`
    if (asked === 'POST /api/send-email') return sendCodeEmail(request, settings)
    if (asked === 'GET /api/figures') return giveFigures(request, settings)
    if (asked === 'POST /api/feedback') return passOnFeedback(request, settings, reporterFor(settings))
    return new Response(null, { status: 404 })
  },

  /** Runs at the times set in wrangler.jsonc, and is told which of them it is. */
  async scheduled({ cron, scheduledTime }: { cron: string; scheduledTime: number }, settings: Settings) {
    const reporter = reporterFor(settings)
    // Something that fails every minute would use up Sentry's free reports, so most runs don't report.
    const isTimeToReport = cron !== everyMinute || new Date(scheduledTime).getUTCMinutes() % minutesBetweenSigns === 0
    let failure: unknown
    try {
      if (cron === everyMinute) {
        try {
          await sendNotifications(settings)
        } finally {
          await tellAboutNewMembers(settings)
        }
      } else {
        await useTheDatabase(settings)
        if (new Date(scheduledTime).getUTCHours() === nightHour) {
          await cleanUp(settings)
          await warnUnusedAccounts(settings)
        }
      }
    } catch (error) {
      failure = error
    }
    // Few emails are tried in a day, so each one that fails is reported.
    if (isTimeToReport || failure instanceof NotEmailed) {
      try {
        // Notifications that did not get through are tried again. The database knows if they keep failing.
        if (failure instanceof NotEmailed) await warn(reporter, 'emails_failing')
        else if (failure && !(failure instanceof NotDelivered)) throw failure
        if (cron === everyMinute) await reportProblems(reporter, settings)
      } catch (error) {
        await reportCrash(reporter, error)
      }
      if (cron === everyMinute) await giveSignOfLife(reporter)
    }
    // Shows up as a failed run at Cloudflare.
    if (failure) throw failure
  },
}

const reporterFor = (settings: Settings): Reporter => ({
  dsn: settings.SENTRY_DSN,
  version: settings.VERSION ?? 'unknown',
  release: settings.RELEASE,
  part: 'program',
})

/** Supabase pauses a free database that nobody uses for a week. */
async function useTheDatabase(settings: Settings) {
  await callDatabase(settings, 'stay_awake')
  // The first release makes this key, see scripts/release.sh.
  if (settings.SENDER_KEY) {
    await callDatabase(settings, 'job_finished', { sender_key: settings.SENDER_KEY, job: 'use_the_database' })
  }
}

/** Removes personal details from old trips, and accounts that nobody uses. See docs/clean-up.md. */
async function cleanUp({ SENDER_KEY: sender_key, ...settings }: Settings) {
  if (!sender_key) return
  await callDatabase(settings, 'clean_up_trips', { sender_key })
  await callDatabase(settings, 'delete_unused_accounts', { sender_key })
  await callDatabase(settings, 'forget_closed_accounts', { sender_key })
  await callDatabase(settings, 'job_finished', { sender_key, job: 'clean_up' })
}

/** Tells the owner what the database says has stopped working, or may be misuse. */
async function reportProblems(reporter: Reporter, settings: Settings) {
  const { SENDER_KEY: sender_key } = settings
  if (!sender_key) return
  const problems: { warning: string; job: string | null }[] = await callDatabase(settings, 'problems_to_report', { sender_key })
  for (const { warning, job } of problems) {
    if (isWarning(warning)) await warn(reporter, warning, job ?? undefined)
  }
}
