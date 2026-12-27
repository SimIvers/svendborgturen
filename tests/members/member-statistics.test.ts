import { beforeEach, expect, inject, test } from 'vitest'
import { connect } from '../made-up-people'
import { codeFor, setClock, signedInMember, signedInWithoutDetails, visitor } from './people'
import { book, post, postedTrip, type Person } from './trips'

// The figures cover everyone, so these tests run on their own, and in a year that no other test uses.

const database = inject('database')
const owner = connect(database, database.secretKey)

const nothing = {
  asked_for_a_code: 0,
  typed_the_code: 0,
  finished_sign_up: 0,
  offered_first_trip: 0,
  booked_first_seat: 0,
  got_started: 0,
  opened_app: 0,
  closed_account: 0,
}

beforeEach(async () => {
  const { error } = await owner.from('counted_steps').delete().like('month', '2032-%')
  if (error) throw error
  setClock('2032-01-05T06:00:00+01:00')
})

/** What the person running the service sees about the year of these tests. */
async function statistics() {
  const { data, error } = await owner.from('member_statistics').select().like('month', '2032-%')
  if (error) throw error
  return data
}

/** The first two steps happen at Supabase's sign-in, which always uses the real time. */
async function codes() {
  const { data, error } = await owner.from('member_statistics').select()
  if (error) throw error
  return {
    asked: data.reduce((sum, { asked_for_a_code }) => sum + asked_for_a_code, 0),
    typed: data.reduce((sum, { typed_the_code }) => sum + typed_the_code, 0),
  }
}

async function finishSignUp(person: Person) {
  const { error } = await person.rpc('complete_sign_up', { name: 'Asta Holm', phone: '12345678', is_adult: true })
  if (error) throw error
}

/** Someone who became a member at the time the clock shows. */
async function newMember() {
  const person = await signedInWithoutDetails()
  await finishSignUp(person)
  return person
}

async function ok(call: PromiseLike<{ error: unknown }>) {
  const { error } = await call
  if (error) throw error
}

test('count asking for a code and typing it once for each new person', async () => {
  const before = await codes()
  const email = `${crypto.randomUUID()}@example.com`
  const person = visitor()

  await ok(person.auth.signInWithOtp({ email }))
  expect(await codes()).toEqual({ asked: before.asked + 1, typed: before.typed })

  await ok(person.auth.verifyOtp({ email, token: await codeFor(email), type: 'email' }))
  const after = { asked: before.asked + 1, typed: before.typed + 1 }
  expect(await codes()).toEqual(after)

  // Signing in is not signing up.
  await ok(person.auth.updateUser({ password: crypto.randomUUID() }))
  expect(await codes()).toEqual(after)
})

test('count a new member as signed up and as someone who opened the app', async () => {
  await newMember()

  // Exactly these columns, so that nothing about a single member is added without a thought.
  expect(await statistics()).toEqual([{ month: '2032-01', ...nothing, finished_sign_up: 1, opened_app: 1 }])
})

test('count a member once in each month they open the app, in Danish time', async () => {
  const member = await newMember()
  setClock('2032-01-20T08:00:00+01:00')
  await ok(member.rpc('app_opened'))
  // In UTC, this is still January.
  setClock('2032-02-01T00:10:00+01:00')
  await ok(member.rpc('app_opened'))
  setClock('2032-02-09T08:00:00+01:00')
  await ok(member.rpc('app_opened'))

  expect(await statistics()).toEqual([
    { month: '2032-02', ...nothing, opened_app: 1 },
    { month: '2032-01', ...nothing, finished_sign_up: 1, opened_app: 1 },
  ])
})

test('count only the first trip a member offers', async () => {
  const driver = await newMember()
  await ok(post(driver, { day: '2032-01-10' }))
  await ok(post(driver, { day: '2032-01-11' }))

  expect(await statistics()).toMatchObject([{ offered_first_trip: 1, booked_first_seat: 0, got_started: 1 }])
})

test('count only the first seat a member books, also after the trip has lost its personal details', async () => {
  const passenger = await newMember()
  const [first, second] = [await postedTrip({ day: '2032-01-10' }), await postedTrip({ day: '2032-01-11' })]
  await ok(book(passenger, first.id))
  await ok(owner.from('bookings').update({ passenger_id: null }).eq('trip_id', first.id))
  await ok(book(passenger, second.id))

  expect(await statistics()).toMatchObject([{ booked_first_seat: 1 }])
})

test('count someone who both offers and books as getting started once', async () => {
  const others = await postedTrip({ day: '2032-01-10' })
  const [{ got_started: before }] = await statistics()
  const [offersFirst, booksFirst] = [await newMember(), await newMember()]

  await ok(post(offersFirst, { day: '2032-01-12' }))
  await ok(book(offersFirst, others.id))
  await ok(book(booksFirst, others.id))
  await ok(post(booksFirst, { day: '2032-01-12' }))

  expect(await statistics()).toMatchObject([{ booked_first_seat: 2, got_started: before + 2 }])
})

test('a booking that is refused counts nothing', async () => {
  const driver = await postedTrip({ day: '2032-01-10' })
  const before = await statistics()

  expect((await book(driver.driver, driver.id)).error?.message).toBe('own_trip')

  expect(await statistics()).toEqual(before)
})

test('keep what a member did after they delete their account, and count that they left', async () => {
  const member = await newMember()
  await ok(post(member, { day: '2032-01-10' }))
  setClock('2032-02-03T08:00:00+01:00')
  await ok(member.rpc('delete_my_account'))

  expect(await statistics()).toEqual([
    { month: '2032-02', ...nothing, closed_account: 1 },
    { month: '2032-01', ...nothing, finished_sign_up: 1, opened_app: 1, offered_first_trip: 1, got_started: 1 },
  ])
})

test('can not be read by members or visitors, and neither can the steps behind them', async () => {
  for (const person of [visitor(), await signedInMember()]) {
    for (const table of ['member_statistics', 'counted_steps']) {
      expect((await person.from(table).select()).error?.code).toBe('42501')
    }
  }
})
