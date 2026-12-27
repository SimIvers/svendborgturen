import { afterEach, inject } from 'vitest'
import { emailedCode } from '../emails'
import * as madeUp from '../made-up-people'

const database = inject('database')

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

/** Someone who has not signed in. With the secret key, it is the person running the service. */
export function visitor(key = database.publicKey) {
  return madeUp.connect(database, key, {
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers)
        if (testTime) headers.set('x-test-clock', testTime)
        return fetch(input, { ...init, headers })
      },
    },
  })
}

/** The newest code emailed to an address, once this many have been sent. */
export const codeFor = (email: string, count = 1) => emailedCode(database, email, count)

async function signedIn(login: { email: string; password: string }) {
  const person = visitor()
  const { error } = await person.auth.signInWithPassword(login)
  if (error) throw error
  return person
}

/** A new made-up person who is signed in, but has not given their details yet. */
export const signedInWithoutDetails = async () => signedIn(await madeUp.createAccount(database))

/** A new made-up member, signed in the same way as in the app. */
export const signedInMember = async (name?: string) => signedIn(await madeUp.createMember(database, name))
