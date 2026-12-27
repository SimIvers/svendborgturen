import { beforeEach, describe, expect, test } from 'vitest'
import { noAddress } from '../made-up-people'
import { setClock, signedInMember, signedInWithoutDetails, visitor } from './people'
import { book, drives, find, joined, post, postedTrip, trip, type Person } from './trips'

const { direction: _, ...posted } = trip

/** Changes a trip that was posted as `trip`. What isn't mentioned stays as it was. */
const change = (person: Person, trip_id: string, changes: object = {}) =>
  person.rpc('change_trip', { trip_id, ...posted, ...changes })

/** A new driver with one posted trip, and this many passengers on it. */
async function tripWithPassengers(count: number, changes: object = {}) {
  const [trip, ...passengers] = await Promise.all([
    postedTrip(changes),
    ...Array.from({ length: count }, () => signedInMember()),
  ])
  for (const passenger of passengers) {
    const { error } = await book(passenger, trip.id)
    if (error) throw error
  }
  return { ...trip, passengers }
}

beforeEach(() => setClock('2027-01-04T06:00:00+01:00'))

describe('changing a trip', () => {
  test('moves the time, address and seats, and the arrival follows', async () => {
    const [{ id, name, driver }, member] = await Promise.all([postedTrip(), signedInMember()])
    const elsewhere = { street: 'Bergmannsvej', house_number: '4A', town: 'Thurø, 5700 Svendborg' }

    const { error } = await change(driver, id, { departure: '09:15', ...elsewhere, seats: 5 })

    expect(error).toBeNull()
    const times = { departs_at: '2027-01-04T08:15:00+00:00', arrives_at: '2027-01-04T08:55:00+00:00' }
    expect((await drives(driver)).data).toEqual([
      { id, direction: 'to_nyborg', ...times, ...elsewhere, seats: 5, passengers: [] },
    ])
    const { street, town } = elsewhere
    expect((await find(member, name)).data).toMatchObject([{ id, ...times, street, town, seats_left: 5 }])
  })

  test('moves the day while nobody has booked', async () => {
    const { id, driver } = await postedTrip()

    const { error } = await change(driver, id, { day: '2027-07-05' })

    expect(error).toBeNull()
    expect((await drives(driver)).data).toMatchObject([{ departs_at: '2027-07-05T05:30:00+00:00' }])
  })

  test('is possible until departure', async () => {
    const { id, driver } = await postedTrip()

    setClock('2027-01-04T07:29:59+01:00')
    expect((await change(driver, id, { departure: '07:35' })).error).toBeNull()

    setClock('2027-01-04T07:35:00+01:00')
    expect((await change(driver, id, { departure: '09:00' })).error?.message).toBe('trip_departed')
  })

  test.each([
    ['no day', { day: null }, 'day_missing'],
    ['no time', { departure: null }, 'time_missing'],
    ['a time that has passed', { departure: '05:59' }, 'trip_in_past'],
    ['the time it is now', { departure: '06:00' }, 'trip_in_past'],
    ['a day more than a year away', { day: '2028-01-05' }, 'trip_too_far_ahead'],
    ['a time that is skipped', { day: '2027-03-28', departure: '02:30' }, 'time_skipped'],
    ['no address', noAddress, 'address_missing'],
    ['half an address', { house_number: null }, 'address_invalid'],
    ['no seats', { seats: null }, 'seats_invalid'],
    ['0 seats', { seats: 0 }, 'seats_invalid'],
    ['9 seats', { seats: 9 }, 'seats_invalid'],
  ])('is refused with %s, and nothing changes', async (_, wrong, reason) => {
    const { id, driver } = await postedTrip()
    const before = await drives(driver)

    const { error } = await change(driver, id, { departure: '10:00', seats: 7, ...wrong })

    expect(error?.message).toBe(reason)
    expect((await drives(driver)).data).toEqual(before.data)
  })

  test("can't change the direction", async () => {
    const { id, driver } = await postedTrip()

    const { error } = await change(driver, id, { direction: 'from_nyborg' })

    // PGRST202: there is no such operation.
    expect(error?.code).toBe('PGRST202')
    expect((await drives(driver)).data).toMatchObject([{ direction: 'to_nyborg' }])
  })

  test('is refused for everyone but the driver', async () => {
    const { id, driver, passengers } = await tripWithPassengers(1)
    const [member, unfinished] = await Promise.all([signedInMember(), signedInWithoutDetails()])
    const before = await drives(driver)

    const reasons = []
    for (const person of [passengers[0]!, member, unfinished]) {
      reasons.push((await change(person, id, { departure: '10:00' })).error?.message)
    }

    expect(reasons).toEqual(['trip_not_found', 'trip_not_found', 'not_a_member'])
    expect((await change(visitor(), id)).error?.code).toBe('42501')
    expect((await drives(driver)).data).toEqual(before.data)
  })

  test('is refused for a trip that is not there', async () => {
    const driver = await signedInMember()

    expect((await change(driver, '00000000-0000-4000-8000-000000000000')).error?.message).toBe('trip_not_found')
  })
})

describe('changing a trip that someone has booked', () => {
  test('keeps their seats, shows them the new time and place, and tells how many they are', async () => {
    const { id, name, driver, passengers } = await tripWithPassengers(2)

    const { data, error } = await change(driver, id, { departure: '08:00', house_number: '99' })

    expect(error).toBeNull()
    expect(data).toBe(2)
    for (const passenger of passengers) {
      expect((await joined(passenger)).data).toMatchObject([
        { id, departs_at: '2027-01-04T07:00:00+00:00', arrives_at: '2027-01-04T07:40:00+00:00', house_number: '99' },
      ])
    }
    expect((await find(driver, name)).data).toMatchObject([{ seats_left: 1 }])
  })

  test('is refused on another day, and nothing changes', async () => {
    const { id, driver } = await tripWithPassengers(1)
    const before = await drives(driver)

    for (const day of ['2027-01-05', '2028-01-04']) {
      expect((await change(driver, id, { day, departure: '10:00' })).error?.message).toBe('day_locked')
    }
    expect((await drives(driver)).data).toEqual(before.data)
  })

  test('goes by the Danish day, not the one in UTC', async () => {
    const { id, driver } = await tripWithPassengers(1, { day: '2027-01-05', departure: '00:30' })

    expect((await change(driver, id, { day: '2027-01-04', departure: '23:30' })).error?.message).toBe('day_locked')
    expect((await change(driver, id, { day: '2027-01-05', departure: '01:30' })).error).toBeNull()
  })

  test('can offer as few seats as are booked, but no fewer', async () => {
    const { id, name, driver } = await tripWithPassengers(2)

    expect((await change(driver, id, { seats: 1 })).error?.message).toBe('seats_booked')
    expect((await find(driver, name)).data).toMatchObject([{ seats_left: 1 }])
    expect((await change(driver, id, { seats: 2 })).error).toBeNull()
    expect((await find(driver, name)).data).toMatchObject([{ seats_left: 0 }])
  })

  test('never leaves more passengers than seats, or on a day they did not choose, when both happen at once', async () => {
    // Many at once on several trips, because a few may happen to arrive one after another.
    const people = await Promise.all(Array.from({ length: 6 }, () => signedInMember()))
    const driver = await signedInMember()
    const days = ['2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09', '2027-01-10']
    for (const day of days) await post(driver, { day, seats: 6 })
    const trips = (await drives(driver)).data!

    for (const [index, { id }] of trips.entries()) {
      // Every trip gets a new day in February and one seat, if nobody has booked by then.
      const moved = { day: `2027-02-0${index + 1}`, seats: 1 }
      const [changed, ...booked] = await Promise.all([
        change(driver, id, moved),
        ...people.map((person) => book(person, id)),
      ])
      const passengers = booked.filter(({ error }) => !error).length
      const [after] = (await drives(driver).eq('id', id)).data!

      expect(after.passengers).toHaveLength(passengers)
      expect(passengers).toBeLessThanOrEqual(after.seats)
      if (changed.error) expect(['day_locked', 'seats_booked']).toContain(changed.error.message)
      expect(after.departs_at.slice(0, 10)).toBe(changed.error ? days[index] : moved.day)
    }
  })
})

describe('a new time that overlaps another trip', () => {
  test('is refused when the driver drives or rides on the other one', async () => {
    const [{ id, driver }, other] = await Promise.all([postedTrip(), postedTrip({ departure: '12:00' })])
    await post(driver, { departure: '10:00' })
    await book(driver, other.id)

    for (const departure of ['09:21', '10:39', '11:21', '12:39']) {
      expect((await change(driver, id, { departure })).error?.message).toBe('trip_overlaps')
    }
    expect((await change(driver, id, { departure: '09:20' })).error).toBeNull()
    expect((await change(driver, id, { departure: '10:40' })).error).toBeNull()
  })

  test('is allowed when only the old time of the same trip is in the way', async () => {
    const { id, driver } = await postedTrip()

    expect((await change(driver, id, { departure: '07:45' })).error).toBeNull()
  })

  test('is allowed when a passenger is on the other one, who keeps both', async () => {
    const { id, driver, passengers } = await tripWithPassengers(1)
    await post(passengers[0]!, { departure: '09:00' })

    const { error } = await change(driver, id, { departure: '09:00' })

    expect(error).toBeNull()
    expect((await joined(passengers[0]!)).data).toHaveLength(1)
    expect((await drives(passengers[0]!)).data).toHaveLength(1)
  })

  test("doesn't stop that passenger from changing the address and seats of their own trip", async () => {
    const { id, driver, passengers } = await tripWithPassengers(1)
    const passenger = passengers[0]!
    await post(passenger, { departure: '09:00' })
    const [own] = (await drives(passenger)).data!
    await change(driver, id, { departure: '09:00' })

    const sameTime = await change(passenger, own.id, { departure: '09:00', house_number: '99', seats: 2 })
    const stillOverlapping = await change(passenger, own.id, { departure: '09:05' })

    expect(sameTime.error).toBeNull()
    expect(stillOverlapping.error?.message).toBe('trip_overlaps')
  })

  test('is refused when the driver posts a trip at the same moment', async () => {
    const { id, driver } = await postedTrip()
    const days = ['2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09']

    for (const day of days) {
      await Promise.all(
        Array.from({ length: 6 }, () => [change(driver, id, { day }), post(driver, { day })]).flat(),
      )
    }

    const departures = (await drives(driver)).data!.map((trip) => trip.departs_at)
    expect(new Set(departures).size).toBe(departures.length)
  })
})

test('the number of seats on a changed trip is not remembered for the next one', async () => {
  const { id, driver } = await postedTrip({ seats: 3 })

  await change(driver, id, { seats: 1 })

  expect((await driver.from('my_profile').select('last_seats').single()).data).toEqual({ last_seats: 3 })
})
