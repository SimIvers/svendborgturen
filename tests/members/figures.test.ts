import { beforeAll, beforeEach, expect, inject, test, vi, afterEach } from 'vitest'
import { makeSenderKeys } from '../../scripts/make-sender-keys'
import worker from '../../worker/index'
import { connect } from '../made-up-people'
import { setClock, signedInMember, visitor } from './people'
import { book, bookedTrip, cancel, leave, postedTrip } from './trips'

// The totals for the owner's dashboard, see docs/statistics.md. They cover everyone, so this file runs alone.

const database = inject('database')
const owner = connect(database, database.secretKey)
const sender = await makeSenderKeys()
const key = 'a-made-up-key-that-is-long-enough-for-this'
const settings = {
  SUPABASE_URL: database.url,
  SUPABASE_PUBLISHABLE_KEY: database.publicKey,
  ...sender.secrets,
  FIGURES_KEY: key as string | undefined,
}
const now = '2033-01-05T12:00:00+01:00'

beforeAll(async () => {
  const { error } = await owner.from('sender').upsert(sender.row)
  if (error) throw error
})

beforeEach(() => {
  setClock(now)
  const realFetch = globalThis.fetch
  vi.stubGlobal('fetch', (input: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers)
    if (input.includes('/rpc/figures')) headers.set('x-test-clock', now)
    return realFetch(input, { ...init, headers })
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
})

const ask = (authorization?: string, changes: Partial<typeof settings> = {}, method = 'GET') =>
  worker.fetch(
    new Request('https://svendborgturen.example.com/api/figures', { method, headers: authorization ? { authorization } : {} }),
    { ...settings, ...changes },
  )

async function figures(): Promise<Record<string, number>> {
  const answer = await ask(`Bearer ${key}`)
  expect(answer.status).toBe(200)
  return answer.json()
}

/** How much each total has grown since. */
function growth(before: Record<string, number>, after: Record<string, number>) {
  return Object.fromEntries(Object.keys(after).map((name) => [name, after[name]! - before[name]!]))
}

test('gives totals of members, trips and seats, and nothing else', async () => {
  const before = await figures()

  // Six members: three drivers and three passengers.
  await postedTrip({ day: '2033-01-08', seats: 2 })
  const upcoming = await bookedTrip({ day: '2033-01-09', seats: 3 })
  await book(await signedInMember(), upcoming.id)
  const calledOff = await bookedTrip({ day: '2033-01-10', seats: 4 })
  await cancel(calledOff.driver, calledOff.id)

  // Exactly these, so that nothing about a single member or trip is added without a thought.
  expect(growth(before, await figures())).toEqual({
    sign_ups: 6,
    members: 6,
    trips_offered: 3,
    trips_cancelled: 1,
    seats_booked: 2,
    upcoming_trips: 2,
    upcoming_seats: 5,
    upcoming_seats_booked: 2,
  })
})

test('counts a trip that has departed, but not as upcoming', async () => {
  const before = await figures()
  setClock('2033-01-05T06:00:00+01:00')
  await bookedTrip({ day: '2033-01-05', departure: '07:30' })

  expect(growth(before, await figures())).toMatchObject({ trips_offered: 1, seats_booked: 1, upcoming_trips: 0, upcoming_seats_booked: 0 })
})

test('still counts the sign-up of someone who has left, and not the seat of a passenger who gave it up', async () => {
  const before = await figures()
  const { id, passenger } = await bookedTrip({ day: '2033-01-11' })
  await leave(passenger, id)
  const { error } = await passenger.rpc('delete_my_account')
  if (error) throw error

  expect(growth(before, await figures())).toMatchObject({ sign_ups: 2, members: 1, seats_booked: 0 })
})

test('answers only whoever has the key, and does not let the answer be kept on the way', async () => {
  for (const guess of [undefined, 'Bearer', 'Bearer a-guess', key, `Bearer ${key}x`]) {
    const answer = await ask(guess)
    expect(answer.status).toBe(401)
    expect(await answer.text()).toBe('')
  }
  expect((await ask(`Bearer ${key}`)).headers.get('cache-control')).toBe('no-store')
})

test('is closed until the owner has made a key, and only gives', async () => {
  for (const FIGURES_KEY of [undefined, '']) expect((await ask('Bearer ', { FIGURES_KEY })).status).toBe(404)
  expect((await ask('Bearer undefined', { FIGURES_KEY: undefined })).status).toBe(404)
  expect((await ask(`Bearer ${key}`, {}, 'POST')).status).toBe(404)
})

test('says that it failed, without details, if the database does not answer', async () => {
  const answer = await ask(`Bearer ${key}`, { SENDER_KEY: 'a guess' })
  expect(answer.status).toBe(502)
  expect(await answer.text()).toBe('')
})

test('the database gives the totals to the program only', async () => {
  for (const person of [visitor(), await signedInMember()]) {
    expect((await person.rpc('figures', { sender_key: 'a guess' })).error?.message).toMatch(/sender_unknown|permission denied/)
  }
})
