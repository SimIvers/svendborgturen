/**
 * Sends one made-up problem of each kind to Sentry, so that the owner can see that the emails arrive:
 *   SENTRY_DSN=... node scripts/try-warnings.ts test|live
 * GitHub runs it, see .github/workflows/try-warnings.yml.
 */
import { giveSignOfLife, reportCrash, warn, type Reporter } from '../src/errorReports.ts'

const [version] = process.argv.slice(2)
const { SENTRY_DSN: dsn, GITHUB_SHA: release } = process.env
if (version !== 'test' && version !== 'live') throw new Error('Say which version: test or live')
if (!dsn) throw new Error('SENTRY_DSN is missing. See docs/warnings.md.')

const reporter: Reporter = { dsn, version, release, part: 'program' }
// A new name each time, because Sentry only emails about the first report of a problem. It also keeps
// these apart from the real ones, which must still give an email afterwards.
const name = `only_a_try_${Date.now()}`

const isTaken = [
  await reportCrash(reporter, Object.assign(new Error('Nothing is wrong'), { name })),
  await warn(reporter, 'notifications_failing', name),
  await warn(reporter, 'emails_failing', name),
  await warn(reporter, 'feedback_failing', name),
  await warn(reporter, 'job_late', name),
  await warn(reporter, 'many_cancellations', name),
  await warn(reporter, 'many_drivers', name),
  // As if the program had stopped. Its next real sign of life, within half an hour, ends this problem.
  await giveSignOfLife(reporter, 'error'),
  await giveSignOfLife(reporter, 'error'),
]
if (isTaken.includes(false)) throw new Error('Sentry did not take every report. Is SENTRY_DSN copied correctly?')
console.log('Sentry has taken one report of each kind. Eight problems should arrive by email within half an hour. Some may share an email.')
