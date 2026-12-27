import { text, type Problem } from './text'

/**
 * After these, the change may or may not have been saved, so the member can try again.
 * After any other problem, trying again would not help.
 */
export const isUnanswered = (problem?: Problem) => problem === 'no_connection' || problem === 'unknown'

/** Long enough for a slow connection, in milliseconds. After that the member may try again. */
export const longestWait = 15_000

/**
 * Finds the problem to show for an error from the sign-in service (code) or the database (message).
 * The database gives the status next to the error, not inside it, so pass that along too.
 */
export function problemFrom(error: { code?: string; message: string; status?: number }): Problem {
  for (const name of [error.code, error.message]) {
    // The sign-in service calls it 'unknown' when our own program refuses. The message then has the name.
    if (name && name !== 'unknown' && Object.hasOwn(text.problems, name)) return name as Problem
  }
  // Status 0 means that there was no answer at all.
  return error.status === 0 ? 'no_connection' : 'unknown'
}
