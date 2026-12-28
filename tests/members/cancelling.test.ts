import { beforeEach, describe, expect, test } from 'vitest'
import { address, madeUpName } from '../made-up-people'
import { setClock, signedInMember, signedInWithoutDetails, visitor } from './people'
import {
  book,
  bookedTrip,
  cancel,
  cancelled,
  change,
  drives,
  find,
  joined,
  leave,
  memberWithContactDetails,
  post,
  postedTrip,
  savedNews,
  type Person,
} from './trips'

beforeEach(() => setClock('2027-01-04T06:00:00+01:00'))

describe('cancelling a trip', () => {
  test('takes it out of Find trips at once, and nobody can book it', async () => {
    const [{ id, name, driver, passenger }, member] = await Promise.all([bookedTrip(), signedInMember()])

    const { error } = await cancel(driver, id)

    expect(error).toBeNull()
    for (const person of [driver, passenger, member]) expect((await find(person, name)).data).toEqual([])
    expect((await book(member, id)).error?.message).toBe('trip_cancelled')
    expect((await book(passenger, id)).error?.message).toBe('trip_cancelled')
  })

  test('moves it from the planned trips to the cancelled ones, for everyone on it', async () => {
    const [{ id, driver, passenger }, member] = await Promise.all([bookedTrip(), signedInMember()])
    expect((await cancelled(driver)).data).toEqual([])

    await cancel(driver, id, 'Bilen er gået i stykker.')

    expect((await drives(driver)).data).toEqual([])
    expect((await joined(passenger)).data).toEqual([])
    const details = {
      id,
      direction: 'to_nyborg',
      departs_at: '2027-01-04T06:30:00+00:00',
      arrives_at: '2027-01-04T07:10:00+00:00',
      ...address,
      message: 'Bilen er gået i stykker.',
    }
    expect((await cancelled(driver)).data).toMatchObject([{ ...details, is_mine: true }])
    expect((await cancelled(passenger)).data).toMatchObject([{ ...details, is_mine: false }])
    expect((await cancelled(member)).data).toEqual([])
  })

  test('lets the driver and passengers reach each other until departure, but not the passengers', async () => {
    const [driver, first, second] = await Promise.all([
      memberWithContactDetails('11 11 11 11'),
      memberWithContactDetails('22 22 22 22'),
      memberWithContactDetails('33 33 33 33'),
    ])
    await post(driver.person)
    const [{ id }] = (await drives(driver.person)).data!
    await book(first.person, id)
    await book(second.person, id)
    const contact = ({ name, phone }: typeof driver) => ({ name, phone, gets_notifications: false })

    await cancel(driver.person, id)

    setClock('2027-01-04T07:29:59+01:00')
    expect((await cancelled(driver.person)).data).toMatchObject([
      { contacts: [contact(first), contact(second)], other_passengers: [] },
    ])
    expect((await cancelled(first.person)).data).toMatchObject([
      { contacts: [contact(driver)], other_passengers: [second.name] },
    ])
    const seenByFirst = JSON.stringify((await cancelled(first.person)).data)
    expect(seenByFirst).not.toContain(second.phone)
    // Nobody sees anyone else's email.
    const seenByDriver = JSON.stringify((await cancelled(driver.person)).data)
    for (const { email } of [driver, first, second]) expect(seenByFirst + seenByDriver).not.toContain(email)

    setClock('2027-01-04T07:30:00+01:00')
    for (const { person } of [driver, first]) {
      const answers = await Promise.all([cancelled(person), drives(person), joined(person)])
      expect(answers.map(({ data }) => data)).toEqual([[], [], []])
    }
  })

  test('frees the time for other trips, for the driver and the passengers', async () => {
    const [{ id, driver, passenger }, { id: another }] = await Promise.all([bookedTrip(), postedTrip()])
    // The other way, because a driver has only one trip a day in each direction.
    const wayBack = { direction: 'from_nyborg' }
    expect((await post(driver, wayBack)).error?.message).toBe('trip_overlaps')
    expect((await book(passenger, another)).error?.message).toBe('booking_overlaps')

    await cancel(driver, id)

    expect((await post(driver, wayBack)).error).toBeNull()
    expect((await book(passenger, another)).error).toBeNull()
  })

  test('leaves the other trips as they were', async () => {
    const { id, name, driver, passenger } = await bookedTrip()
    await post(driver, { day: '2027-01-05' })
    const [, { id: nextDay }] = (await drives(driver)).data!
    await book(passenger, nextDay)

    await cancel(driver, id, 'Hej')

    expect((await drives(driver)).data).toMatchObject([{ id: nextDay }])
    expect((await joined(passenger)).data).toMatchObject([{ id: nextDay }])
    expect((await find(passenger, name)).data).toMatchObject([{ id: nextDay, is_booked: true }])
  })

  test('is possible until departure', async () => {
    const [first, second] = await Promise.all([bookedTrip(), bookedTrip()])

    setClock('2027-01-04T07:29:59+01:00')
    expect((await cancel(first.driver, first.id)).error).toBeNull()

    setClock('2027-01-04T07:30:00+01:00')
    expect((await cancel(second.driver, second.id)).error?.message).toBe('trip_departed')
    expect((await drives(second.driver)).data).toHaveLength(1)
    expect((await joined(second.passenger)).data).toHaveLength(1)
    expect(await savedNews(second.id)).toEqual([])
  })

  test('is only for the driver', async () => {
    const [{ id, driver, passenger }, member, person] = await Promise.all([
      bookedTrip(),
      signedInMember(),
      signedInWithoutDetails(),
    ])

    for (const someone of [passenger, member, person]) {
      expect((await cancel(someone, id)).error?.message).toBe('trip_not_found')
    }
    expect((await cancel(visitor(), id)).error?.code).toBe('42501')
    expect((await visitor().from('cancelled_trips').select()).error?.code).toBe('42501')
    expect((await drives(driver)).data).toHaveLength(1)
  })

  test('is final: the trip can’t be changed or left afterwards', async () => {
    const { id, driver, passenger } = await bookedTrip()
    await cancel(driver, id)

    expect((await change(driver, id)).error?.message).toBe('trip_cancelled')
    expect((await leave(passenger, id)).error?.message).toBe('trip_cancelled')

    expect((await cancelled(driver)).data![0].contacts).toHaveLength(1)
    expect((await cancelled(passenger)).data).toHaveLength(1)
  })

  test('never leaves a passenger without the news, when people book and leave at the same moment', async () => {
    const days = Array.from({ length: 8 }, (_, index) => `2027-02-0${index + 1}`)
    const name = madeUpName()
    const [driver, booker, leaver] = await Promise.all([signedInMember(name), signedInMember(), signedInMember()])
    for (const day of days) await post(driver, { day })
    const trips = (await drives(driver)).data!
    for (const { id } of trips) await book(leaver, id)

    const answers = await Promise.all(
      trips.map(async ({ id }) => {
        const [cancelling, booking, leaving] = await Promise.all([cancel(driver, id), book(booker, id), leave(leaver, id)])
        expect(cancelling.error).toBeNull()
        return { id, booked: !booking.error, left: !leaving.error }
      }),
    )

    const idsOf = async (person: Person) => (await cancelled(person)).data!.map(({ id }) => id).sort()
    const expected = (isOn: (answer: (typeof answers)[number]) => boolean) =>
      answers.filter(isOn).map(({ id }) => id).sort()
    expect(await idsOf(booker)).toEqual(expected(({ booked }) => booked))
    expect(await idsOf(leaver)).toEqual(expected(({ left }) => !left))
    expect((await joined(booker)).data).toEqual([])
    expect((await joined(leaver)).data).toEqual([])
  })
})

describe('the message to the passengers', () => {
  test('is saved together with cancelling', async () => {
    const { id, driver } = await bookedTrip()

    await cancel(driver, id, '  Jeg er syg.\n\nBeklager! ')

    expect(await savedNews(id)).toEqual([{ kind: 'cancelled', message: 'Jeg er syg. Beklager!' }])
  })

  test('is optional', async () => {
    const { id, driver, passenger } = await bookedTrip()

    await cancel(driver, id, ' ')

    expect(await savedNews(id)).toEqual([{ kind: 'cancelled', message: null }])
    expect((await cancelled(passenger)).data).toMatchObject([{ message: null }])
  })

  test('doesn’t show what a passenger wrote when they left', async () => {
    const [{ id, driver, passenger }, leaver] = await Promise.all([bookedTrip(), signedInMember()])
    await book(leaver, id)
    await leave(leaver, id, 'Kun til chaufføren')

    await cancel(driver, id, 'Til alle')

    expect((await cancelled(passenger)).data).toMatchObject([{ message: 'Til alle' }])
    expect((await cancelled(leaver)).data).toEqual([])
  })

  test('has at most 200 characters, and a longer one changes nothing', async () => {
    const { id, driver } = await bookedTrip()

    expect((await cancel(driver, id, 'a'.repeat(201))).error?.message).toBe('message_too_long')
    expect((await drives(driver)).data).toHaveLength(1)
    expect((await cancel(driver, id, 'a'.repeat(200))).error).toBeNull()
  })

  test('is saved once when cancelling arrives several times at the same moment', async () => {
    const { id, driver } = await bookedTrip()

    const answers = await Promise.all(Array.from({ length: 8 }, () => cancel(driver, id, 'Hej')))

    const reasons = answers.map(({ error }) => error?.message ?? 'cancelled').sort()
    expect(reasons).toEqual(['cancelled', ...Array(7).fill('trip_cancelled')])
    expect(await savedNews(id)).toHaveLength(1)
  })
})
