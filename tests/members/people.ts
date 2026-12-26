import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'
import { afterEach, inject } from 'vitest'

const { url, publicKey, secretKey } = inject('database')

let testTime: string | undefined

/**
 * Sets the time for everyone in this test. Other test files are not affected.
 * Write the time with its offset from UTC: '2027-01-15T07:30:00+01:00' in winter, '+02:00' in summer.
 */
export function setClock(time: string) {
  testTime = time
}

afterEach(() => {
  testTime = undefined
})

function connect(key: string) {
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers)
        if (testTime) headers.set('x-test-clock', testTime)
        return fetch(input, { ...init, headers })
      },
    },
  })
}

/** Someone who has not signed in. */
export function visitor() {
  return connect(publicKey)
}

/** A new made-up member, signed in the same way as in the app. */
export async function signedInMember() {
  const login = { email: `${randomUUID()}@example.com`, password: randomUUID() }

  const created = await connect(secretKey).auth.admin.createUser({ ...login, email_confirm: true })
  if (created.error) throw created.error

  const member = connect(publicKey)
  const signedIn = await member.auth.signInWithPassword(login)
  if (signedIn.error) throw signedIn.error
  return member
}
