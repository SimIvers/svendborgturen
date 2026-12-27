import type { Problem } from './text'

/** Checks a new password, and returns what is wrong with it. */
export async function problemWithPassword(password: string): Promise<Problem | undefined> {
  if (password.length < 8) return 'weak_password'
  // The sign-in service's limit. It counts bytes, and æ, ø and å take two each.
  if (new TextEncoder().encode(password).length > 72) return 'password_too_long'
  try {
    if (await isLeaked(password)) return 'password_leaked'
  } catch {
    return 'password_not_checked'
  }
}

/**
 * Looks the password up in Have I Been Pwned's list of leaked passwords.
 * The password is scrambled here on the phone, and only the first 5 of the 40 characters are sent.
 * The answer is every leaked password that starts the same way, and we compare the rest here.
 */
async function isLeaked(password: string) {
  const bytes = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(password))
  const hash = Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()

  const response = await fetch(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`, {
    signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) throw new Error(`The list of leaked passwords answered ${response.status}`)
  const leaked = (await response.text()).split(/\r?\n/)
  return leaked.some((line) => line.split(':')[0] === hash.slice(5))
}
