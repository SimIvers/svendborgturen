import { text, type Problem } from './text'

/** Finds the problem to show for an error from the sign-in service (code) or the database (message). */
export function problemFrom(error: { code?: string; message: string; status?: number }): Problem {
  for (const name of [error.code, error.message]) {
    if (name && Object.hasOwn(text.problems, name)) return name as Problem
  }
  // Neither service answered.
  return error.status === 0 || error.message.includes('fetch') ? 'no_connection' : 'unknown'
}
