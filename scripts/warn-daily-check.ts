/**
 * Tells the owner by email, through Sentry, that the daily check found something wrong. See docs/warnings.md.
 * GitHub runs it, see .github/workflows/daily-check.yml.
 */
import { warn } from '../src/errorReports.ts'

const { SENTRY_DSN: dsn, GITHUB_SHA: release } = process.env
if (!dsn) throw new Error('SENTRY_DSN is missing. See docs/warnings.md.')
if (!(await warn({ dsn, version: 'live', release, part: 'program' }, 'job_late', 'daily_check'))) {
  throw new Error('Sentry did not take the warning.')
}
