import { text, type Problem } from './text'

/**
 * Finds the problem to show for an error from the sign-in service (code) or the database (message).
 * The database gives the status next to the error, not inside it, so pass that along too.
 */
export function problemFrom(error: { code?: string; message: string; status?: number }): Problem {
  for (const name of [error.code, error.message]) {
    if (name && Object.hasOwn(text.problems, name)) return name as Problem
  }
  // Status 0 means that there was no answer at all.
  return error.status === 0 ? 'no_connection' : 'unknown'
}
