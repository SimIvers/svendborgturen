import type { Problems } from './Form'
import { problemFrom } from './problems'
import type { Problem } from './text'

/**
 * Finds what is wrong with a name and phone number before they are sent.
 * The database checks this too. Here we can show everything that is missing at once.
 */
export function problemsWithDetails({ name = '', phone = '' }: Record<string, string>): Problems {
  const problems: Problems = {}
  if (!name.trim()) problems.name = 'name_missing'
  if (phone.replace(/\D/g, '').length < 8) problems.phone = 'phone_invalid'
  return problems
}

const fieldOf: Partial<Record<Problem, string>> = {
  name_missing: 'name',
  name_too_long: 'name',
  phone_invalid: 'phone',
  not_adult: 'adult',
}

/** Puts the database's refusal next to the field it is about. */
export function refusedDetails(error: { message: string; status?: number }): Problems {
  const problem = problemFrom(error)
  return { [fieldOf[problem] ?? 'form']: problem }
}
