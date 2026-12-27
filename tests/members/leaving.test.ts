import { beforeEach, describe, expect, inject, test } from 'vitest'
import { connect } from '../made-up-people'
import { setClock, signedInMember, signedInWithoutDetails, visitor } from './people'
import { book, drives, find, joined, memberWithContactDetails, post, postedTrip, type Person } from './trips'

const leave = (person: Person, trip_id: string, message?: string | null) =>
  person.rpc('leave_trip', { trip_id, message })

/** What is saved for the notifications about a trip. Members can't read it, so this uses the owner's key. */
async function savedNews(trip_id: string) {
  const database = inject('database')
  const { data, error } = await connect(database, database.secretKey)
    .from('trip_news')
    .select('kind, message')
    .eq('trip_id', trip_id)
    .order('id')
  if (error) throw error
  return data
}

/** A trip with one passenger. */
async function bookedTrip(changes: object = {}) {
  const [trip, passenger] = await Promise.all([postedTrip(changes), signedInMember()])
  const { error } = await book(passenger, trip.id)
  if (error) throw error
  return { ...trip, passenger }
}

beforeEach(() => setClock('2027-01-04T06:00:00+01:00'))

describe('leaving a trip', () => {
  test('frees the seat at once, and someone else can book it', async () => {
    const [{ id, name, driver, passenger }, next] = await Promise.all([bookedTrip({ seats: 1 }), signedInMember()])
    expect((await book(next, id)).error?.message).toBe('trip_full')

    const { error } = await leave(passenger, id)

    expect(error).toBeNull()
    expect((await joined(passenger)).data).toEqual([])
    expect((await find(passenger, name)).data).toMatchObject([{ seats_left: 1, is_booked: false }])
    expect((await drives(driver)).data).toMatchObject([{ id, passengers: [] }])
    expect((await book(next, id)).error).toBeNull()
  })

  test("ends the driver's and the passenger's access to each other's contact details", async () => {
    const [driver, passenger] = await Promise.all([
      memberWithContactDetails('11 11 11 11'),
      memberWithContactDetails('22 22 22 22'),
    ])
    await post(driver.person, { house_number: '987Z' })
    const [{ id }] = (await drives(driver.person)).data!
    await book(passenger.person, id)
    const seenBy = async (person: Person) => {
      const answers = await Promise.all([find(person, driver.name), drives(person), joined(person)])
      return JSON.stringify(answers.map(({ data }) => data))
    }
    expect(await seenBy(passenger.person)).toContain(driver.phone)
    expect(await seenBy(driver.person)).toContain(passenger.phone)

    await leave(passenger.person, id)

    for (const detail of [driver.phone, driver.email, '987Z']) {
      expect(await seenBy(passenger.person)).not.toContain(detail)
    }
    for (const detail of [passenger.name, passenger.phone, passenger.email]) {
      expect(await seenBy(driver.person)).not.toContain(detail)
    }
  })

  test('only gives up their own seat, on that trip', async () => {
    const [{ id, name, driver, passenger }, other] = await Promise.all([bookedTrip(), signedInMember()])
    await post(driver, { day: '2027-01-05' })
    const [, { id: nextDay }] = (await drives(driver)).data!
    await Promise.all([book(other, id), book(passenger, nextDay)])

    await leave(passenger, id)

    expect((await joined(other)).data).toMatchObject([{ id, other_passengers: [] }])
    expect((await joined(passenger)).data).toMatchObject([{ id: nextDay }])
    expect((await find(other, name)).data).toMatchObject([{ seats_left: 2 }, { seats_left: 2 }])
  })

  test('lets the member book the same trip again, or another at the same time', async () => {
    const [{ id, passenger }, { id: another }] = await Promise.all([bookedTrip(), postedTrip()])
    expect((await book(passenger, another)).error?.message).toBe('booking_overlaps')

    await leave(passenger, id)
    expect((await book(passenger, another)).error).toBeNull()
    await leave(passenger, another)
    expect((await book(passenger, id)).error).toBeNull()

    expect((await joined(passenger)).data).toMatchObject([{ id }])
  })

  test('is possible until departure', async () => {
    const [first, second] = await Promise.all([bookedTrip(), bookedTrip()])

    setClock('2027-01-04T07:29:59+01:00')
    expect((await leave(first.passenger, first.id)).error).toBeNull()

    setClock('2027-01-04T07:30:00+01:00')
    expect((await leave(second.passenger, second.id)).error?.message).toBe('too_late_to_leave')
    expect((await joined(second.passenger)).data).toHaveLength(1)
    expect(await savedNews(second.id)).toEqual([])
  })

  test('is refused for the driver, and for others without a seat', async () => {
    const [{ id, driver }, member, person] = await Promise.all([
      bookedTrip(),
      signedInMember(),
      signedInWithoutDetails(),
    ])

    for (const someone of [driver, member, person]) {
      expect((await leave(someone, id)).error?.message).toBe('not_booked')
    }
    expect((await leave(member, '00000000-0000-4000-8000-000000000000')).error?.message).toBe('not_booked')
    expect((await leave(visitor(), id)).error?.code).toBe('42501')
    expect((await drives(driver)).data![0].passengers).toHaveLength(1)
  })
})

describe('the message to the driver', () => {
  test('is saved together with leaving', async () => {
    const { id, passenger } = await bookedTrip()

    const { error } = await leave(passenger, id, '  Mit møde er aflyst.\n\nGod tur! ')

    expect(error).toBeNull()
    expect(await savedNews(id)).toEqual([{ kind: 'left', message: 'Mit møde er aflyst. God tur!' }])
  })

  test.each([undefined, null, '', ' \n\u00a0 '])('is optional (%j)', async (message) => {
    const { id, passenger } = await bookedTrip()

    await leave(passenger, id, message)

    expect(await savedNews(id)).toEqual([{ kind: 'left', message: null }])
  })

  test('has at most 200 characters, and a longer one changes nothing', async () => {
    const { id, passenger } = await bookedTrip()

    expect((await leave(passenger, id, 'a'.repeat(201))).error?.message).toBe('message_too_long')
    expect((await joined(passenger)).data).toHaveLength(1)
    expect(await savedNews(id)).toEqual([])
    expect((await leave(passenger, id, 'a'.repeat(200))).error).toBeNull()
  })

  test('is saved once when leaving arrives several times at the same moment', async () => {
    const { id, passenger } = await bookedTrip()

    const answers = await Promise.all(Array.from({ length: 8 }, () => leave(passenger, id, 'Hej')))

    const reasons = answers.map(({ error }) => error?.message ?? 'left').sort()
    expect(reasons).toEqual(['left', ...Array(7).fill('not_booked')])
    expect(await savedNews(id)).toHaveLength(1)
  })

  test("can't be read or changed by members or visitors directly", async () => {
    const { id, driver, passenger } = await bookedTrip()
    await leave(passenger, id, 'Hej')

    const answers = await Promise.all([
      visitor().from('trip_news').select(),
      driver.from('trip_news').select(),
      passenger.from('trip_news').select(),
      passenger.from('trip_news').insert({ trip_id: id, kind: 'left' }),
      passenger.from('trip_news').update({ message: 'X' }).eq('trip_id', id),
      passenger.from('trip_news').delete().eq('trip_id', id),
    ])

    expect(answers.map(({ error }) => error?.code)).toEqual(Array(6).fill('42501'))
  })
})
