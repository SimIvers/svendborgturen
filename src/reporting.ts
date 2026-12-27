import { reportCrash, warn, type Reporter } from './errorReports'

const reporter: Reporter = {
  dsn: import.meta.env.VITE_SENTRY_DSN,
  version: import.meta.env.MODE,
  release: import.meta.env.VITE_RELEASE,
  part: 'app',
  phone: /iPhone|iPad|Android/.exec(navigator.userAgent)?.[0],
}

/** What has been reported since the app was opened. A crash can repeat itself many times a second. */
const reported = new Set<string>()
const mostReports = 5

/** Reports every mistake in the app's own code that nothing else catches, also while a screen is drawn. */
export function reportCrashes() {
  window.addEventListener('error', ({ error }) => report(error))
  window.addEventListener('unhandledrejection', ({ reason }) => report(reason))
}

function report(error: unknown) {
  // Other programs in the browser, such as ad blockers, make mistakes too. Theirs don't come from the app's files.
  if (!(error instanceof Error) || !error.stack?.includes(`${location.origin}/assets/`)) return
  if (reported.has(error.stack) || reported.size >= mostReports) return
  reported.add(error.stack)
  reportCrash(reporter, error)
}

/** Warns the owner if a code was not emailed because of the email service, and not because of what the person did. */
export function warnIfEmailsFail({ code, message, status = 0 }: { code?: string; message: string; status?: number }) {
  const isFailing =
    status >= 500 ||
    code === 'email_address_not_authorized' ||
    // Our program at Cloudflare, which sends the emails, did not answer Supabase.
    code?.startsWith('hook_') ||
    // The limit for everyone together. The one for each person has the same code, and starts with "For security purposes".
    message === 'email rate limit exceeded'
  if (isFailing) warn(reporter, 'emails_failing')
}
