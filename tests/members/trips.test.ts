import { beforeEach, describe, expect, test } from 'vitest'
import { address, details, madeUpName, noAddress } from '../made-up-people'
import { setClock, signedInMember, signedInWithoutDetails, visitor } from './people'

type Person = Awaited<ReturnType<typeof signedInMember>>

const trip = { direction: 'to_nyborg', day: '2027-01-04', departure: '07:30', ...address, seats: 3 }

const post = (person: Person, changes: object = {}) => person.rpc('post_trip', { ...trip, ...changes })

/** The trips by one driver that this person finds, soonest first. */
const find = (person: Person, driver: string) =>
  person.from('upcoming_trips').select().eq('driver_name', driver).order('departs_at')

const drives = (person: Person) => person.from('trips_i_drive').select().order('departs_at')

const utc = (time: string) => new Date(time).toISOString()

beforeEach(() => setClock('2027-01-04T06:00:00+01:00'))

describe('posting a trip', () => {
  test('shows it to other members without the house number', async () => {
    const name = madeUpName()
    const [driver, other] = await Promise.all([signedInMember(name), signedInMember()])

    const { error } = await post(driver)
    const found = await find(other, name)

    expect(error).toBeNull()
    // Everything another member gets. Anything added here must be allowed by "Who sees what" in the spec.
    expect(found.data).toEqual([
      {
        id: expect.any(String),
        direction: 'to_nyborg',
        departs_at: '2027-01-04T06:30:00+00:00',
        arrives_at: '2027-01-04T07:10:00+00:00',
        street: 'Møllergade',
        town: '5700 Svendborg',
        driver_name: name,
        seats_left: 3,
        is_mine: false,
      },
    ])
  })

  test('shows the driver the whole trip, and nobody else', async () => {
    const [driver, other] = await Promise.all([signedInMember(), signedInMember()])

    await post(driver, { direction: 'from_nyborg' })

    expect((await drives(driver)).data).toEqual([
      {
        id: expect.any(String),
        direction: 'from_nyborg',
        departs_at: '2027-01-04T06:30:00+00:00',
        arrives_at: '2027-01-04T07:10:00+00:00',
        ...address,
        seats: 3,
      },
    ])
    expect((await drives(other)).data).toEqual([])
  })

  test('marks the trip as their own for the driver', async () => {
    const name = madeUpName()
    const driver = await signedInMember(name)

    await post(driver)

    expect((await find(driver, name)).data).toMatchObject([{ is_mine: true }])
  })

  test.each([1, 8])('is possible with %i seats, which are remembered for the next trip', async (seats) => {
    const driver = await signedInMember()
    const lastSeats = () => driver.from('my_profile').select('last_seats').single()
    const before = await lastSeats()

    const { error } = await post(driver, { seats })

    expect(before.data).toEqual({ last_seats: null })
    expect(error).toBeNull()
    expect((await lastSeats()).data).toEqual({ last_seats: seats })
  })

  test.each([
    ['no direction', { direction: null }, 'direction_invalid'],
    ['an unknown direction', { direction: 'to_odense' }, 'direction_invalid'],
    ['no day', { day: null }, 'day_missing'],
    ['no time', { departure: null }, 'time_missing'],
    ['no address', noAddress, 'address_missing'],
    ['half an address', { house_number: null }, 'address_invalid'],
    ['no seats', { seats: null }, 'seats_invalid'],
    ['0 seats', { seats: 0 }, 'seats_invalid'],
    ['9 seats', { seats: 9 }, 'seats_invalid'],
    ['yesterday', { day: '2027-01-03' }, 'trip_in_past'],
    ['the time it is now', { departure: '06:00' }, 'trip_in_past'],
    ['a day more than a year away', { day: '2028-01-05' }, 'trip_too_far_ahead'],
    ['a day that never comes', { day: 'infinity' }, 'trip_too_far_ahead'],
  ])('is refused with %s, and nothing is saved', async (_, wrong, reason) => {
    const driver = await signedInMember()

    const { error } = await post(driver, wrong)

    expect(error?.message).toBe(reason)
    expect((await drives(driver)).data).toEqual([])
  })

  test('is possible one minute from now, and a year ahead', async () => {
    const driver = await signedInMember()

    const soon = await post(driver, { departure: '06:01' })
    const late = await post(driver, { day: '2028-01-04' })

    expect([soon.error, late.error]).toEqual([null, null])
  })

  test('is refused for someone who has not finished signing up, who sees no trips either', async () => {
    const name = madeUpName()
    const [driver, person] = await Promise.all([signedInMember(name), signedInWithoutDetails()])
    await post(driver)

    expect((await post(person)).error?.message).toBe('not_a_member')
    expect((await find(person, name)).data).toEqual([])
  })
})

describe('two trips by the same driver', () => {
  test.each([
    ['at the same time', '07:30'],
    ['39 minutes earlier', '06:51'],
    ['39 minutes later', '08:09'],
  ])('are refused %s, also in the other direction', async (_, departure) => {
    const driver = await signedInMember()
    await post(driver)

    const { error } = await post(driver, { departure, direction: 'from_nyborg' })

    expect(error?.message).toBe('trip_overlaps')
    expect((await drives(driver)).data).toHaveLength(1)
  })

  test('are allowed when one starts exactly as the other ends', async () => {
    const driver = await signedInMember()
    await post(driver)

    const before = await post(driver, { departure: '06:50' })
    const after = await post(driver, { departure: '08:10' })

    expect([before.error, after.error]).toEqual([null, null])
  })

  test('are refused when they are posted at the same moment', async () => {
    const driver = await signedInMember()

    // Many at once on several days, because a few may happen to arrive one after another.
    const days = ['2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09']

    for (const day of days) await Promise.all(Array.from({ length: 12 }, () => post(driver, { day })))

    const trips = (await drives(driver)).data!
    expect(trips.map((trip) => trip.departs_at.slice(0, 10))).toEqual(days)
  })

  test("don't stop another driver", async () => {
    const [driver, other] = await Promise.all([signedInMember(), signedInMember()])
    await post(driver)

    expect((await post(other)).error).toBeNull()
  })
})

describe('a trip that has departed', () => {
  test('leaves Find trips at departure, and My trips at midnight after its day', async () => {
    const name = madeUpName()
    const driver = await signedInMember(name)
    await post(driver, { departure: '23:50' })
    const seen = async (time: string) => {
      setClock(time)
      return { found: (await find(driver, name)).data?.length, mine: (await drives(driver)).data?.length }
    }

    expect(await seen('2027-01-04T23:49:59+01:00')).toEqual({ found: 1, mine: 1 })
    expect(await seen('2027-01-04T23:50:00+01:00')).toEqual({ found: 0, mine: 1 })
    expect(await seen('2027-01-04T23:59:59+01:00')).toEqual({ found: 0, mine: 1 })
    expect(await seen('2027-01-05T00:00:00+01:00')).toEqual({ found: 0, mine: 0 })
  })

  test('stays in My trips until Danish midnight in summer time too', async () => {
    const driver = await signedInMember()
    await post(driver, { day: '2027-07-05' })

    setClock('2027-07-05T23:59:59+02:00')
    expect((await drives(driver)).data).toHaveLength(1)
    setClock('2027-07-06T00:00:00+02:00')
    expect((await drives(driver)).data).toHaveLength(0)
  })
})

describe('on the days the clock changes', () => {
  test.each([
    ['before summer time', '2027-03-27', '07:30', '2027-03-27T07:30:00+01:00', '2027-03-27T08:10:00+01:00'],
    ['on the first day of summer time', '2027-03-28', '07:30', '2027-03-28T07:30:00+02:00', '2027-03-28T08:10:00+02:00'],
    ['across the change to summer time', '2027-03-28', '01:30', '2027-03-28T01:30:00+01:00', '2027-03-28T03:10:00+02:00'],
    ['on the last day of summer time', '2027-10-30', '07:30', '2027-10-30T07:30:00+02:00', '2027-10-30T08:10:00+02:00'],
    ['after the change to winter time', '2027-10-31', '07:30', '2027-10-31T07:30:00+01:00', '2027-10-31T08:10:00+01:00'],
    // This time comes twice that night. The app shows the same one.
    ['in the hour that comes twice', '2027-10-31', '02:30', '2027-10-31T02:30:00+01:00', '2027-10-31T03:10:00+01:00'],
  ])('the times are right %s', async (_, day, departure, departs, arrives) => {
    const driver = await signedInMember()

    const { error } = await post(driver, { day, departure })
    const [saved] = (await drives(driver)).data!

    expect(error).toBeNull()
    expect([utc(saved.departs_at), utc(saved.arrives_at)]).toEqual([utc(departs), utc(arrives)])
  })

  test('a time that is skipped is refused', async () => {
    const driver = await signedInMember()

    const { error } = await post(driver, { day: '2027-03-28', departure: '02:30' })

    expect(error?.message).toBe('time_skipped')
  })
})

describe('the house number and the trips themselves', () => {
  test("can't be reached around the rules", async () => {
    const name = madeUpName()
    const [driver, other] = await Promise.all([signedInMember(name), signedInMember()])
    await post(driver)

    const asked = await other.from('upcoming_trips').select('house_number')
    const filtered = await find(other, name).eq('house_number', address.house_number)
    const read = await other.from('trips').select()
    const added = await other.from('trips').insert({ seats: 1 })
    const changed = await other.from('trips').update({ seats: 8 }).eq('town', address.town)
    const removed = await other.from('trips').delete().eq('town', address.town)
    const throughView = await driver.from('trips_i_drive').delete().eq('town', address.town)
    const ownView = await driver.from('trips_i_drive').update({ seats: 8 }).eq('town', address.town)

    // 42703: there is no such column. 42501: not allowed.
    expect([asked, filtered].map(({ error }) => error?.code)).toEqual(['42703', '42703'])
    const refused = [read, added, changed, removed, throughView, ownView]
    expect(refused.map(({ error }) => error?.code)).toEqual(refused.map(() => '42501'))
  })

  test('are closed to visitors', async () => {
    const person = visitor()

    const answers = await Promise.all([
      person.rpc('post_trip', trip),
      person.from('upcoming_trips').select(),
      person.from('trips_i_drive').select(),
      person.from('trips').select(),
    ])

    expect(answers.map(({ error }) => error?.code)).toEqual(['42501', '42501', '42501', '42501'])
  })
})

test("the driver's name follows their profile", async () => {
  const [before, after] = [madeUpName(), madeUpName()]
  const driver = await signedInMember(before)
  await post(driver)

  await driver.rpc('update_my_profile', { name: after, phone: details.phone })

  expect((await find(driver, before)).data).toEqual([])
  expect((await find(driver, after)).data).toHaveLength(1)
})
