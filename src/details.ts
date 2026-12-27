import type { Address } from './addresses'
import type { Problems } from './Form'
import { problemFrom } from './problems'
import type { Problem } from './text'

/** The picked address as the database wants it. Every part is null when there is none. */
export const pickedAddress = ({ street, house_number, town }: Record<string, string>) => ({
  street: street ?? null,
  house_number: house_number ?? null,
  town: town ?? null,
})

/** The address in a profile from the database, if there is one. */
export const savedAddress = ({ street, house_number, town }: ReturnType<typeof pickedAddress>): Address | undefined =>
  street && house_number && town ? { street, house_number, town } : undefined

/** Whether this is 8 digits, however they are spaced, with or without +45. The database has the same rule. */
const isDanishPhone = (phone: string) => /^(\+45|0045)?\d{8}$/.test(phone.replace(/[\s().-]/g, ''))

/**
 * Finds what is wrong with a name, phone number and address before they are sent.
 * The database checks this too. Here we can show everything that is missing at once.
 */
export function problemsWithDetails({ name = '', phone = '', address = '', street }: Record<string, string>): Problems {
  const problems: Problems = {}
  if (!name.trim()) problems.name = 'name_missing'
  if (!isDanishPhone(phone)) problems.phone = 'phone_invalid'
  if (address.trim() && !street) problems.address = 'address_not_picked'
  return problems
}

const fieldOf: Partial<Record<Problem, string>> = {
  name_missing: 'name',
  name_too_long: 'name',
  phone_invalid: 'phone',
  address_invalid: 'address',
  not_adult: 'adult',
}

/** Puts the database's refusal next to the field it is about. */
export function refusedDetails(error: { message: string; status?: number }): Problems {
  const problem = problemFrom(error)
  return { [fieldOf[problem] ?? 'form']: problem }
}
