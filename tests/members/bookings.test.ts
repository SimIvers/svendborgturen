import { beforeEach, describe, expect, test } from 'vitest'
import { address, madeUpName } from '../made-up-people'
import { setClock, signedInMember, signedInWithoutDetails, visitor } from './people'
import { drives, find, post, type Person } from './trips'

const book = (person: Person, trip_id: string, changes: object = {}) => person.rpc('book_seat', { trip_id, ...changes })

/** The trips that this person is a passenger on, soonest first. */
const joined = (person: Person) => person.from('trips_i_joined').select().order('departs_at')

/** A new driver with one posted trip. */
async function postedTrip(changes: object = {}) {
  const name = madeUpName()
  const driver = await signedInMember(name)
  const { error } = await post(driver, changes)
  if (error) throw error
  const [{ id }] = (await drives(driver)).data!
  return { id: id as string, name, driver }
}

/** A new member with a phone number of their own, and what others may or may not see of them. */
async function memberWithContactDetails(phone: string) {
  const name = madeUpName()
  const person = await signedInMember(name)
  const { error } = await person.rpc('update_my_profile', { name, phone })
  if (error) throw error
  const { data } = await person.auth.getUser()
  return { person, name, phone, email: data.user!.email! }
}

const seatsLeft = async (person: Person, driver: string) => (await find(person, driver)).data![0].seats_left

beforeEach(() => setClock('2027-01-04T06:00:00+01:00'))

describe('booking a seat', () => {
  test('puts the trip among those the member has joined, and takes one seat', async () => {
    const [{ id, name, driver }, passenger] = await Promise.all([postedTrip(), signedInMember()])

    const { error } = await book(passenger, id)

    expect(error).toBeNull()
    expect((await joined(passenger)).data).toMatchObject([{ id, driver_name: name }])
    expect((await drives(passenger)).data).toEqual([])
    expect((await joined(driver)).data).toEqual([])
    expect((await find(passenger, name)).data).toMatchObject([{ seats_left: 2, is_booked: true, is_mine: false }])
    expect((await find(driver, name)).data).toMatchObject([{ seats_left: 2, is_booked: false, is_mine: true }])
  })

  test('is refused on a full trip, which other members can still see', async () => {
    const [{ id, name }, first, second] = await Promise.all([postedTrip({ seats: 1 }), signedInMember(), signedInMember()])
    await book(first, id)

    const { error } = await book(second, id)

    expect(error?.message).toBe('trip_full')
    expect((await joined(second)).data).toEqual([])
    expect((await find(second, name)).data).toMatchObject([{ seats_left: 0, is_booked: false }])
  })

  test('gives the last seat to exactly one of those who book at the same moment', async () => {
    // Many at once on several trips, because a few may happen to arrive one after another.
    const people = await Promise.all(Array.from({ length: 10 }, () => signedInMember()))
    const { name, driver } = await postedTrip({ day: '2027-01-05', seats: 1 })
    for (const day of ['2027-01-06', '2027-01-07', '2027-01-08']) await post(driver, { day, seats: 1 })
    const trips = (await drives(driver)).data!

    for (const { id } of trips) {
      const answers = await Promise.all(people.map((person) => book(person, id)))
      const reasons = answers.map(({ error }) => error?.message ?? 'booked').sort()
      expect(reasons).toEqual(['booked', ...Array(9).fill('trip_full')])
    }
    expect((await find(driver, name)).data!.map((trip) => trip.seats_left)).toEqual([0, 0, 0, 0])
  })

  test("is refused on the member's own trip", async () => {
    const { id, driver } = await postedTrip()

    expect((await book(driver, id)).error?.message).toBe('own_trip')
  })

  test('is refused the second time, also when both arrive at the same moment', async () => {
    const [{ id, name }, passenger] = await Promise.all([postedTrip({ seats: 8 }), signedInMember()])

    const answers = await Promise.all(Array.from({ length: 8 }, () => book(passenger, id)))

    const reasons = answers.map(({ error }) => error?.message ?? 'booked').sort()
    expect(reasons).toEqual([...Array(7).fill('already_booked'), 'booked'])
    expect(await seatsLeft(passenger, name)).toBe(7)
  })

  test.each([
    ['a trip that is not there', '00000000-0000-4000-8000-000000000000'],
    ['no trip', null],
  ])('is refused for %s', async (_, id) => {
    const passenger = await signedInMember()

    expect((await book(passenger, id as string)).error?.message).toBe('trip_not_found')
  })

  test('is refused for someone who has not finished signing up, and for visitors', async () => {
    const [{ id }, person] = await Promise.all([postedTrip(), signedInWithoutDetails()])

    expect((await book(person, id)).error?.message).toBe('not_a_member')
    expect((await book(visitor(), id)).error?.code).toBe('42501')
  })
})

describe('a trip that overlaps another the member is on', () => {
  test.each([
    ['39 minutes earlier', '06:51'],
    ['at the same time', '07:30'],
    ['39 minutes later', '08:09'],
  ])("can't be booked %s, whether they drive or ride on the other one", async (_, departure) => {
    const [{ id: first }, { id: second }, driving, riding] = await Promise.all([
      postedTrip(),
      postedTrip({ departure, direction: 'from_nyborg' }),
      signedInMember(),
      signedInMember(),
    ])
    await post(driving)
    await book(riding, first)

    const answers = await Promise.all([book(driving, second), book(riding, second)])

    expect(answers.map(({ error }) => error?.message)).toEqual(['booking_overlaps', 'booking_overlaps'])
    expect((await joined(driving)).data).toEqual([])
    expect((await joined(riding)).data).toHaveLength(1)
  })

  test("can't be posted by a passenger", async () => {
    const [{ id }, passenger] = await Promise.all([postedTrip(), signedInMember()])
    await book(passenger, id)

    const overlapping = await post(passenger, { departure: '08:09' })
    const afterwards = await post(passenger, { departure: '08:10' })

    expect(overlapping.error?.message).toBe('trip_overlaps')
    expect(afterwards.error).toBeNull()
  })

  test('is fine when one starts exactly as the other ends', async () => {
    const [{ id: first }, { id: second }, passenger] = await Promise.all([
      postedTrip(),
      postedTrip({ departure: '08:10' }),
      signedInMember(),
    ])

    const answers = [await book(passenger, first), await book(passenger, second)]

    expect(answers.map(({ error }) => error)).toEqual([null, null])
  })

  test("can't be joined by posting and booking at the same moment", async () => {
    const days = ['2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08']
    const person = await signedInMember()
    const { driver } = await postedTrip({ day: days[0] })
    for (const day of days.slice(1)) await post(driver, { day })
    const trips = (await drives(driver)).data!

    for (const [index, day] of days.entries()) {
      await Promise.all(
        Array.from({ length: 6 }, () => [post(person, { day }), book(person, trips[index].id)]).flat(),
      )
    }

    const on = [...(await drives(person)).data!, ...(await joined(person)).data!]
    expect(on.map((trip) => trip.departs_at.slice(0, 10)).sort()).toEqual(days)
  })
})

describe('close to departure', () => {
  // The trip departs at 07:30.
  test('booking needs a promise to contact the driver from 30 minutes before', async () => {
    const [{ id }, early, late] = await Promise.all([postedTrip(), signedInMember(), signedInMember()])

    setClock('2027-01-04T06:59:59+01:00')
    expect((await book(early, id)).error).toBeNull()

    setClock('2027-01-04T07:00:00+01:00')
    for (const answer of [{}, { will_contact_driver: false }, { will_contact_driver: null }]) {
      expect((await book(late, id, answer)).error?.message).toBe('contact_needed')
    }
    expect((await joined(late)).data).toEqual([])
    expect((await book(late, id, { will_contact_driver: true })).error).toBeNull()
  })

  test('booking closes at departure', async () => {
    const [{ id }, last, tooLate] = await Promise.all([postedTrip(), signedInMember(), signedInMember()])

    setClock('2027-01-04T07:29:59+01:00')
    expect((await book(last, id, { will_contact_driver: true })).error).toBeNull()

    setClock('2027-01-04T07:30:00+01:00')
    expect((await book(tooLate, id, { will_contact_driver: true })).error?.message).toBe('trip_departed')
  })

  test('a joined trip stays in My trips until midnight after its day', async () => {
    const [{ id }, passenger] = await Promise.all([postedTrip(), signedInMember()])
    await book(passenger, id)

    setClock('2027-01-04T23:59:59+01:00')
    expect((await joined(passenger)).data).toHaveLength(1)
    setClock('2027-01-05T00:00:00+01:00')
    expect((await joined(passenger)).data).toEqual([])
  })
})

/** One test for each row of the table in the spec, with a check for each of its three columns. */
describe('who sees what', () => {
  /** Everything that each person can read about the trip, in one piece of text. */
  async function tripSeenByAll() {
    const [driver, first, second, member] = await Promise.all([
      memberWithContactDetails('11 11 11 11'),
      memberWithContactDetails('22 22 22 22'),
      memberWithContactDetails('33 33 33 33'),
      signedInMember(),
    ])
    await post(driver.person, { house_number: '987Z' })
    const [{ id }] = (await drives(driver.person)).data!
    for (const { person } of [first, second]) {
      const { error } = await book(person, id)
      if (error) throw error
    }
    const seenBy = async (person: Person) => {
      const answers = await Promise.all([find(person, driver.name), drives(person), joined(person)])
      return { upcoming: answers[0].data!, drives: answers[1].data!, joined: answers[2].data! }
    }
    return {
      driver,
      first,
      second,
      seen: {
        member: await seenBy(member),
        passenger: await seenBy(first.person),
        driver: await seenBy(driver.person),
      },
    }
  }

  test("time, street, town, seats left and the driver's name: everyone", async () => {
    const { driver, seen } = await tripSeenByAll()
    const shared = {
      departs_at: '2027-01-04T06:30:00+00:00',
      arrives_at: '2027-01-04T07:10:00+00:00',
      street: address.street,
      town: address.town,
      driver_name: driver.name,
      seats_left: 1,
    }

    expect(seen.member.upcoming).toMatchObject([shared])
    expect(seen.passenger.upcoming).toMatchObject([shared])
    expect(seen.driver.upcoming).toMatchObject([shared])
  })

  test('house number: passengers and the driver', async () => {
    const { seen } = await tripSeenByAll()

    expect(JSON.stringify(seen.member)).not.toContain('987Z')
    expect(seen.passenger.joined).toMatchObject([{ house_number: '987Z' }])
    expect(seen.driver.drives).toMatchObject([{ house_number: '987Z' }])
  })

  test("passengers' names: passengers and the driver", async () => {
    const { first, second, seen } = await tripSeenByAll()

    expect(JSON.stringify(seen.member)).not.toContain(first.name)
    expect(JSON.stringify(seen.member)).not.toContain(second.name)
    expect(seen.passenger.joined).toMatchObject([{ other_passengers: [second.name] }])
    expect(seen.driver.drives[0].passengers.map(({ name }: { name: string }) => name)).toEqual([first.name, second.name])
  })

  test("the driver's phone and email: passengers", async () => {
    const { driver, seen } = await tripSeenByAll()

    expect(JSON.stringify(seen.member)).not.toContain(driver.phone)
    expect(JSON.stringify(seen.member)).not.toContain(driver.email)
    expect(seen.passenger.joined).toMatchObject([{ driver_phone: driver.phone, driver_email: driver.email }])
    // "Own" in the table: drivers find their own in My profile.
    const own = await driver.person.from('my_profile').select('phone').single()
    expect(own.data).toEqual({ phone: driver.phone })
  })

  test("passengers' phone and email: only the driver", async () => {
    const { first, second, seen } = await tripSeenByAll()

    for (const detail of [first.phone, first.email, second.phone, second.email]) {
      expect(JSON.stringify(seen.member)).not.toContain(detail)
      expect(JSON.stringify(seen.passenger)).not.toContain(detail)
    }
    expect(seen.driver.drives[0].passengers).toEqual(
      [first, second].map(({ name, phone, email }) => ({ name, phone, email })),
    )
  })

  test('a passenger gets nothing more than this', async () => {
    const { driver, second, seen } = await tripSeenByAll()

    // Anything added here must be allowed by "Who sees what" in the spec.
    expect(seen.passenger.joined).toEqual([
      {
        id: expect.any(String),
        direction: 'to_nyborg',
        departs_at: '2027-01-04T06:30:00+00:00',
        arrives_at: '2027-01-04T07:10:00+00:00',
        street: address.street,
        house_number: '987Z',
        town: address.town,
        driver_name: driver.name,
        driver_phone: driver.phone,
        driver_email: driver.email,
        other_passengers: [second.name],
      },
    ])
  })

  test('visitors see nothing, and nobody can change bookings around the rules', async () => {
    const [{ id }, passenger] = await Promise.all([postedTrip(), signedInMember()])
    await book(passenger, id)

    const answers = await Promise.all([
      visitor().from('trips_i_joined').select(),
      visitor().from('bookings').select(),
      passenger.from('bookings').select(),
      passenger.from('bookings').insert({ trip_id: id }),
      passenger.from('bookings').update({ trip_id: id }).eq('trip_id', id),
      passenger.from('bookings').delete().eq('trip_id', id),
      passenger.from('trips_i_joined').update({ driver_name: 'X' }).eq('id', id),
      passenger.from('trips_i_joined').delete().eq('id', id),
    ])

    // 42501: not allowed. 55000: this view can't be changed by anyone.
    const codes = answers.map(({ error }) => error?.code)
    expect(codes).toEqual([...Array(6).fill('42501'), '55000', '55000'])
  })
})
