import { expect, test } from 'vitest'
import { signedInMember } from './people'
import { bookedTrip, book, cancel, change, drives, find, leave, post, postedTrip, trip } from './trips'

// Everyone hears about a new trip, and the others on a trip hear about each change. These limits are far above what
// people need, and stop someone from sending the others a flood of notifications.

/** Posts this many trips, one a day, and returns the refusal of the first that was refused. */
async function postMany(driver: Awaited<ReturnType<typeof signedInMember>>, count: number) {
  for (let i = 1; i <= count; i++) {
    const day = new Date(Date.parse(trip.day) + i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    const { error } = await post(driver, { day })
    if (error) return error.message
  }
}

test('a driver can have 60 upcoming trips, and cancelled ones count', async () => {
  const { driver, id } = await postedTrip()

  expect(await postMany(driver, 59)).toBeUndefined()
  expect((await post(driver, { departure: '16:00' })).error?.message).toBe('too_many_trips')
  expect((await cancel(driver, id)).error).toBeNull()
  expect((await post(driver, { departure: '16:00' })).error?.message).toBe('too_many_trips')

  const other = await signedInMember()
  expect((await post(other)).error).toBeNull()
})

test('someone can book and leave the same trip 10 times, and others can still book it', async () => {
  const { id } = await postedTrip()
  const passenger = await signedInMember()
  for (let i = 0; i < 10; i++) {
    expect((await book(passenger, id)).error).toBeNull()
    expect((await leave(passenger, id)).error).toBeNull()
  }

  expect((await book(passenger, id)).error?.message).toBe('too_many_changes')
  expect((await book(await signedInMember(), id)).error).toBeNull()
})

test('a driver can change the time or place of a trip 20 times, and can still change the seats and cancel it', async () => {
  const { id, driver, passenger, name } = await bookedTrip()
  for (let i = 0; i < 20; i++) {
    expect((await change(driver, id, { house_number: String(i + 20) })).error).toBeNull()
  }

  expect((await change(driver, id, { house_number: '99' })).error?.message).toBe('too_many_changes')
  expect((await drives(driver)).data![0].house_number).toBe('39')
  expect((await change(driver, id, { house_number: '39', seats: 5 })).error).toBeNull()
  expect((await find(passenger, name)).data![0].seats_left).toBe(4)
  expect((await cancel(driver, id)).error).toBeNull()
})
