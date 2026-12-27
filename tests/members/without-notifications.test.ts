import { describe, expect, test } from 'vitest'
import { madeUpName } from '../made-up-people'
import { makePhone } from '../push'
import { setClock, signedInMember, signedInWithoutDetails, visitor } from './people'
import { book, bookedTrip, cancel, cancelled, change, drives, joined, leave, post, postedTrip, trip, type Person } from './trips'

const connectPhone = async (person: Person) => {
  const { error } = await person.rpc('connect_phone', makePhone().connection)
  if (error) throw error
}

const before = '2027-01-04T06:00:00+01:00'

describe('who gets no notifications', () => {
  /** What the people on a trip learn about each other. */
  const seen = async (driver: Person, passenger: Person) => ({
    driver: (await drives(driver)).data![0].passengers.map((person: any) => person.gets_notifications),
    passenger: (await joined(passenger)).data![0].driver_gets_notifications,
  })

  test('is shown to the driver and to the passengers, and follows their phones', async () => {
    const { driver, passenger } = await bookedTrip()
    expect(await seen(driver, passenger)).toEqual({ driver: [false], passenger: false })

    await connectPhone(passenger)
    expect(await seen(driver, passenger)).toEqual({ driver: [true], passenger: false })

    await connectPhone(driver)
    expect(await seen(driver, passenger)).toEqual({ driver: [true], passenger: true })
  })

  test('includes someone who has signed out on their phone', async () => {
    const { driver, passenger } = await bookedTrip()
    await connectPhone(passenger)
    await passenger.auth.signOut({ scope: 'local' })

    expect((await drives(driver)).data![0].passengers).toMatchObject([{ gets_notifications: false }])
  })

  test('is still shown when the trip is cancelled', async () => {
    const { id, driver, passenger } = await bookedTrip()
    const second = await signedInMember()
    await book(second, id)
    await connectPhone(second)

    await cancel(driver, id)

    expect((await cancelled(driver)).data![0].contacts).toMatchObject([
      { gets_notifications: false },
      { gets_notifications: true },
    ])
    expect((await cancelled(passenger)).data![0].contacts).toMatchObject([{ gets_notifications: false }])
  })

  test('can’t be looked up for other members', async () => {
    const member = await signedInMember()
    for (const person of [visitor(), member]) {
      expect((await person.from('members_with_phones').select()).error?.code).toBe('42501')
    }
  })
})

describe('news about a member’s own trips', () => {
  const news = async (person: Person) => {
    const { data, error } = await person.from('my_trip_news').select().order('id')
    if (error) throw error
    return data
  }
  const kinds = async (person: Person) => (await news(person)).map(({ kind }) => kind)

  test('tells the driver who has booked and left, also without a phone', async () => {
    const [{ id, name, driver }, passengerName] = [await postedTrip(), madeUpName()]
    const [passenger, leaver] = await Promise.all([signedInMember(passengerName), signedInMember()])
    await book(passenger, id)
    await book(leaver, id)
    await leave(leaver, id, 'Mit møde er aflyst.')

    expect(await news(driver)).toEqual([
      {
        id: expect.any(Number),
        kind: 'booked',
        trip_id: id,
        direction: 'to_nyborg',
        departs_at: '2027-01-04T06:30:00+00:00',
        arrives_at: '2027-01-04T07:10:00+00:00',
        street: trip.street,
        town: trip.town,
        driver_name: name,
        passenger_name: passengerName,
        message: null,
        overlaps: false,
      },
      // Not that the other one booked, because they have left since.
      expect.objectContaining({ kind: 'left', message: 'Mit møde er aflyst.' }),
    ])
    expect(await news(passenger)).toEqual([])
    expect(await news(leaver)).toEqual([])
  })

  test('tells a passenger the newest time only, and whether it overlaps another of their trips', async () => {
    const { id, driver, passenger } = await bookedTrip()
    await post(passenger, { departure: '09:00' })

    await change(driver, id, { departure: '08:00' })
    expect(await news(passenger)).toMatchObject([{ kind: 'changed', overlaps: false, passenger_name: null }])

    await change(driver, id, { departure: '08:45' })
    expect(await news(passenger)).toMatchObject([
      { kind: 'changed', departs_at: '2027-01-04T07:45:00+00:00', overlaps: true },
    ])
  })

  test('says only that a trip is cancelled, whatever happened before', async () => {
    const { id, driver, passenger } = await bookedTrip()
    await change(driver, id, { departure: '08:00' })

    await cancel(driver, id, 'Bilen er gået i stykker.')

    expect(await news(passenger)).toMatchObject([{ kind: 'cancelled', message: 'Bilen er gået i stykker.' }])
    expect(await news(driver)).toEqual([])
  })

  test('leaves out changes to a trip the member has left', async () => {
    const { id, driver, passenger } = await bookedTrip()
    await change(driver, id, { departure: '08:00' })
    await leave(passenger, id)

    expect(await kinds(passenger)).toEqual([])
  })

  test('is there until midnight after the day of the trip, like the trip itself', async () => {
    setClock(before)
    const { id, driver, passenger } = await bookedTrip()
    await cancel(driver, id)

    setClock('2027-01-04T23:59:00+01:00')
    expect(await kinds(passenger)).toEqual(['cancelled'])
    setClock('2027-01-05T00:00:00+01:00')
    expect(await kinds(passenger)).toEqual([])
  })

  test('has no new-trip alerts, and never a house number', async () => {
    const { id, driver, passenger } = await bookedTrip()
    await connectPhone(passenger)
    await postedTrip({ day: '2027-01-06' })
    await change(driver, id, { house_number: '14' })

    const found = await news(passenger)
    expect(found.map(({ kind }) => kind)).toEqual(['changed'])
    expect(found[0]).not.toHaveProperty('house_number')
  })

  test('is only for members, and can’t be changed', async () => {
    expect((await visitor().from('my_trip_news').select()).error?.code).toBe('42501')
    const unfinished = await signedInWithoutDetails()
    expect((await unfinished.from('my_trip_news').select()).data).toEqual([])
    const { driver } = await bookedTrip()
    expect((await driver.from('my_trip_news').delete().not('id', 'is', null)).error).not.toBeNull()
    expect(await kinds(driver)).toEqual(['booked'])
  })
})
