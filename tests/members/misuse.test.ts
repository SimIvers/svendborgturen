import { beforeEach, describe, expect, inject, test } from 'vitest'
import { address, details, madeUpName, noAddress } from '../made-up-people'
import { codeFor, setClock, signedInMember, visitor } from './people'
import { book, cancel, cancelled, change, drives, joined, leave, memberWithContactDetails, post, postedTrip, type Person } from './trips'

// What stops someone from collecting other people's phone numbers and house numbers. See docs/misuse.md.

const start = '2027-01-04T06:00:00+01:00'
beforeEach(() => setClock(start))

/** The person running the service. */
const owner = () => visitor(inject('database').secretKey)

describe('phone numbers and house numbers', () => {
  /** A driver and a passenger on a trip on 5 January at 7:30. */
  async function bookedForTomorrow() {
    const [driver, passenger] = await Promise.all([memberWithContactDetails('11 22 33 44'), memberWithContactDetails('55 66 77 88')])
    await post(driver.person, { day: '2027-01-05' })
    const { id } = (await drives(driver.person)).data![0]
    expect((await book(passenger.person, id)).error).toBeNull()
    return { id, driver, passenger }
  }

  test('are hidden until 24 hours before departure, but names, street and town are not', async () => {
    const { driver, passenger } = await bookedForTomorrow()
    const visible = { driver_name: driver.name, street: address.street, town: address.town }

    setClock('2027-01-04T07:29:00+01:00')
    expect((await joined(passenger.person)).data).toMatchObject([{ ...visible, driver_phone: '', house_number: '' }])
    expect((await drives(driver.person)).data![0].passengers).toMatchObject([{ name: passenger.name, phone: '' }])

    setClock('2027-01-04T07:30:00+01:00')
    expect((await joined(passenger.person)).data).toMatchObject([
      { ...visible, driver_phone: driver.phone, house_number: address.house_number },
    ])
    expect((await drives(driver.person)).data![0].passengers).toMatchObject([{ name: passenger.name, phone: passenger.phone }])
  })

  test('are hidden on a cancelled trip too, except the house number for the driver', async () => {
    const { id, driver, passenger } = await bookedForTomorrow()
    await cancel(driver.person, id)

    expect((await cancelled(passenger.person)).data).toMatchObject([
      { house_number: '', contacts: [{ name: driver.name, phone: '' }] },
    ])
    expect((await cancelled(driver.person)).data).toMatchObject([
      { house_number: address.house_number, contacts: [{ name: passenger.name, phone: '' }] },
    ])

    setClock('2027-01-04T07:30:00+01:00')
    expect((await cancelled(passenger.person)).data).toMatchObject([
      { house_number: address.house_number, contacts: [{ phone: driver.phone }] },
    ])
    expect((await cancelled(driver.person)).data).toMatchObject([{ contacts: [{ phone: passenger.phone }] }])
  })

  test('a driver always sees the house number of their own trip', async () => {
    const { driver } = await postedTrip({ day: '2027-02-01' })
    expect((await drives(driver)).data).toMatchObject([{ house_number: address.house_number }])
  })
})

describe('booking with many drivers', () => {
  /** One trip by each of this many new drivers. */
  const byDrivers = (count: number, day = '2027-01-10') => Promise.all(Array.from({ length: count }, () => postedTrip({ day })))

  /** Books and leaves each trip, and returns the refusals. */
  async function bookAndLeave(person: Person, trips: { id: string }[]) {
    const refusals: string[] = []
    for (const { id } of trips) {
      const { error } = await book(person, id)
      if (error) refusals.push(error.message)
      else expect((await leave(person, id)).error).toBeNull()
    }
    return refusals
  }

  test('stops at 10 different drivers in 7 days, also when the seats were given up', async () => {
    const [trips, passenger] = await Promise.all([byDrivers(11), signedInMember()])

    expect(await bookAndLeave(passenger, trips.slice(0, 10))).toEqual([])
    const refused = await book(passenger, trips[10]!.id)
    expect(refused.error?.message).toBe('too_many_drivers')
    // When the first of the ten no longer counts.
    expect(Date.parse(refused.error!.details)).toBe(Date.parse('2027-01-11T06:00:00+01:00'))
    expect((await joined(passenger)).data).toEqual([])

    // Someone they have already booked with is fine, and so is everybody else's booking.
    expect((await book(passenger, trips[3]!.id)).error).toBeNull()
    expect((await book(await signedInMember(), trips[10]!.id)).error).toBeNull()
  })

  test('is possible again 7 days later', async () => {
    const [trips, passenger] = await Promise.all([byDrivers(11, '2027-01-20'), signedInMember()])
    await bookAndLeave(passenger, trips.slice(0, 10))

    setClock('2027-01-11T05:59:00+01:00')
    expect((await book(passenger, trips[10]!.id)).error?.message).toBe('too_many_drivers')
    setClock('2027-01-11T06:00:00+01:00')
    expect((await book(passenger, trips[10]!.id)).error).toBeNull()
  })

  test('does not start again with a new account for the same email', async () => {
    const [trips, passenger] = await Promise.all([byDrivers(11), signedInMember()])
    const email = (await passenger.auth.getUser()).data.user!.email!
    await bookAndLeave(passenger, trips.slice(0, 10))
    expect((await passenger.rpc('delete_my_account')).error).toBeNull()

    const again = visitor()
    await again.auth.signInWithOtp({ email })
    const signedIn = await again.auth.verifyOtp({ email, token: await codeFor(email), type: 'email' })
    expect(signedIn.error).toBeNull()
    expect((await again.rpc('complete_sign_up', { ...details, ...noAddress })).error).toBeNull()

    expect((await book(again, trips[10]!.id)).error?.message).toBe('too_many_drivers')
  })

  test('stops at 10 also when the bookings arrive at the same moment', async () => {
    const days = Array.from({ length: 16 }, (_, index) => `2027-01-${index + 10}`)
    const [trips, passenger] = await Promise.all([Promise.all(days.map((day) => postedTrip({ day }))), signedInMember()])

    const answers = await Promise.all(trips.map(({ id }) => book(passenger, id)))

    expect(answers.filter(({ error }) => !error)).toHaveLength(10)
    expect((await joined(passenger)).data).toHaveLength(10)
  })

  test('leaves a list that members can not see', async () => {
    const person = await signedInMember()
    for (const list of ['recent_drivers', 'members_with_many_drivers', 'members_who_cancel_a_lot']) {
      expect((await person.from(list).select()).error?.code).toBe('42501')
    }
    expect((await person.rpc('possible_misuse')).error?.code).toBe('42501')
  })
})

describe('a driver has one trip a day in each direction', () => {
  test('so a second one is refused, but not the way back, another day or another driver', async () => {
    const { driver } = await postedTrip()

    expect((await post(driver, { departure: '16:00' })).error?.message).toBe('one_trip_a_day')
    expect((await post(driver, { departure: '16:00', direction: 'from_nyborg' })).error).toBeNull()
    expect((await post(driver, { day: '2027-01-05' })).error).toBeNull()
    expect((await post(await signedInMember())).error).toBeNull()
  })

  test('and the day is Danish', async () => {
    const { driver } = await postedTrip({ day: '2027-07-05', departure: '00:30' })

    // Both are on 4 July in UTC.
    expect((await post(driver, { day: '2027-07-04', departure: '20:00' })).error).toBeNull()
    expect((await post(driver, { day: '2027-07-05', departure: '20:00' })).error?.message).toBe('one_trip_a_day')
  })

  test('also when another trip is moved to that day', async () => {
    const { driver } = await postedTrip()
    await post(driver, { day: '2027-01-05' })
    const { id } = (await drives(driver)).data![1]

    expect((await change(driver, id, { departure: '16:00' })).error?.message).toBe('one_trip_a_day')
    expect((await change(driver, id, { day: '2027-01-05', departure: '16:00' })).error).toBeNull()
    expect((await change(driver, id, { day: '2027-01-06' })).error).toBeNull()
  })

  test('and a cancelled trip only counts if somebody had booked it', async () => {
    const [{ id, driver }, passenger] = await Promise.all([postedTrip(), signedInMember()])
    await cancel(driver, id)
    expect((await post(driver, { departure: '10:00' })).error).toBeNull()

    const second = (await drives(driver)).data![0]
    await book(passenger, second.id)
    await cancel(driver, second.id)
    expect((await post(driver, { departure: '16:00' })).error?.message).toBe('one_trip_a_day')
  })

  test('also when both arrive at the same moment', async () => {
    const driver = await signedInMember()
    const days = Array.from({ length: 5 }, (_, index) => `2027-01-1${index}`)
    const hours = ['06', '09', '12', '15', '18']
    for (const day of days) await Promise.all(hours.map((hour) => post(driver, { day, departure: `${hour}:00` })))
    expect((await drives(driver)).data).toHaveLength(days.length)
  })
})

describe('the owner can look up', () => {
  const found = async (name: string) => {
    const { data, error } = await owner().rpc('possible_misuse')
    expect(error).toBeNull()
    return data!.filter((person: { name: string }) => person.name === name)
  }

  test('someone who has cancelled or left 5 trips in 7 days', async () => {
    const [name, other] = [madeUpName(), madeUpName()]
    const [person, driver] = await Promise.all([signedInMember(name), postedTrip({ day: '2027-01-20' })])
    for (const day of ['05', '06', '07', '08']) {
      await post(person, { day: `2027-01-${day}` })
      await cancel(person, (await drives(person)).data![0].id)
    }
    expect(await found(name)).toEqual([])
    // The same trip counts once.
    for (let i = 0; i < 2; i++) {
      await book(person, driver.id)
      await leave(person, driver.id)
    }

    expect(await found(name)).toMatchObject([
      { phone: details.phone, trips_cancelled: 4, trips_left: 1, last_danish_time: '2027-01-04T06:00:00' },
    ])
    expect(await found(other)).toEqual([])
    setClock('2027-01-11T06:00:00+01:00')
    expect(await found(name)).toEqual([])
  })
})
