// Reports problems to Sentry, which emails the owner. Used by the app and by the program at Cloudflare.
// See docs/warnings.md. A report is put together here from a few harmless parts, instead of removing what must not
// be in it. So nothing about a member can slip in with something we forgot. Never add free text to a report.

export interface Reporter {
  /** Where Sentry takes reports. Sentry calls it a DSN. It is not secret. Without it, nothing is reported. */
  dsn?: string
  version: string
  /** The commit that is running. */
  release?: string
  part: 'app' | 'program'
  /** The kind of phone, if known. */
  phone?: string
}

const warnings = {
  notifications_failing: 'Notifications are not reaching members',
  emails_failing: 'Emails can not be sent',
  feedback_failing: 'Feedback from the app can not be sent to GitHub',
  job_late: 'A regular job has not run on time',
  // Something to look at rather than something broken. The date is sent along, never who it is.
  many_cancellations: 'Someone has cancelled or left many trips',
  many_drivers: 'Someone has booked with many drivers',
}
export type Warning = keyof typeof warnings

export const isWarning = (name: string): name is Warning => Object.hasOwn(warnings, name)

/** Reports a mistake in the code. */
export function reportCrash(reporter: Reporter, error: unknown) {
  const { name, message, stack } = error instanceof Error ? error : { name: 'Error', message: 'Not an error', stack: '' }
  return sendEvent(reporter, {
    exception: {
      values: [{ type: name, value: harmless(message), stacktrace: { frames: placesInCode(stack) } }],
    },
  })
}

/**
 * Tells the owner that something needs a look. `about` is the name of a regular job or a date, from the database.
 * Each has its own problem at Sentry.
 */
export function warn(reporter: Reporter, warning: Warning, about?: string) {
  return sendEvent(reporter, {
    // Sentry gathers reports with the same fingerprint in one problem, and emails about it once.
    fingerprint: [warning, about ?? ''],
    exception: { values: [{ type: warnings[warning], value: about ?? 'See docs/warnings.md' }] },
  })
}

/** How often the program tells Sentry that it is running, in minutes. */
export const minutesBetweenSigns = 30

/** Tells Sentry that the program is running. Sentry warns the owner when these stop. Only a try sends 'error'. */
export function giveSignOfLife(reporter: Reporter, status: 'ok' | 'error' = 'ok') {
  return send(reporter, (host, project, key) => ({
    url: `${host}/api/${project}/cron/program-at-cloudflare/${key}/`,
    type: 'application/json',
    body: JSON.stringify({
      status,
      environment: reporter.version,
      monitor_config: {
        schedule: { type: 'interval', value: minutesBetweenSigns, unit: 'minute' },
        checkin_margin: 10,
        // One lost sign is not a problem.
        failure_issue_threshold: 2,
        recovery_threshold: 1,
      },
    }),
  }))
}

function sendEvent(reporter: Reporter, problem: object) {
  const id = crypto.randomUUID().replaceAll('-', '')
  const event = {
    event_id: id,
    timestamp: Date.now() / 1000,
    platform: 'javascript',
    level: 'error',
    environment: reporter.version,
    release: reporter.release || undefined,
    tags: { part: reporter.part, phone: reporter.phone },
    // Sentry must not save the internet address that the report came from.
    sdk: { name: 'svendborgturen', version: '1', settings: { infer_ip: 'never' } },
    ...problem,
  }
  return send(reporter, (host, project, key) => ({
    url: `${host}/api/${project}/envelope/?sentry_key=${key}&sentry_version=7`,
    type: 'text/plain;charset=UTF-8',
    body: [{ event_id: id }, { type: 'event' }, event].map((part) => JSON.stringify(part)).join('\n'),
  }))
}

/**
 * Returns whether Sentry took it. Never fails: a report that can't be sent must not cause a problem of its own.
 */
async function send(
  { dsn }: Reporter,
  request: (host: string, project: string, key: string) => { url: string; type: string; body: string },
): Promise<boolean> {
  if (!dsn) return false
  try {
    const { protocol, host, username, pathname } = new URL(dsn)
    const { url, type, body } = request(`${protocol}//${host}`, pathname.slice(1), username)
    const answer = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': type },
      body,
      // Also when the member leaves the app right after a crash.
      keepalive: true,
      signal: AbortSignal.timeout(10_000),
    })
    await answer.body?.cancel()
    if (!answer.ok) console.error(`Sentry did not take a report: ${answer.status}`)
    return answer.ok
  } catch {
    console.error('A report could not be sent to Sentry')
    return false
  }
}

/**
 * The start of an error message. Browsers put values in quotes, such as what they tried to read, so everything from
 * the first quote is left out. So are emails, long numbers and what comes after a question mark in an address.
 */
const harmless = (message: string) =>
  message
    .replace(/(^|\P{L})["'`´‘’“”„«»][^]*$/u, '$1…')
    .replace(/\S+@\S+/g, '…')
    .replace(/\?\S+/g, '…')
    .replace(/\+?\d(?:[ .-]?\d){5,}/g, '…')
    .slice(0, 200)

/** One line of a stack trace, in Chrome ("at name (file:1:2)") and in Safari ("name@file:1:2"). Only code files count. */
const placeInCode = /^\s*(?:at (?:async |new )*)?(?:([\w$.<>]+)(?: \[as [\w$]+\])?[ @(]+)?[@(]?((?:https?:\/\/[\w.:-]+)?[^\s()?#@]*?([\w.-]+\.[jt]sx?)):(\d+):(\d+)\)?$/

/** Where in the code it went wrong, in the order that Sentry wants: the innermost last. */
function placesInCode(stack = '') {
  return stack
    .split('\n')
    .map((line) => (line.length < 500 ? placeInCode.exec(line) : null))
    .filter((match) => match !== null)
    .map(([, name, address, file, line, column]) => ({
      function: name || '?',
      filename: file,
      // With this, Sentry finds the readable code that is published next to the app.
      abs_path: address!.startsWith('http') ? address : file,
      lineno: Number(line),
      colno: Number(column),
      in_app: true,
    }))
    .reverse()
}
