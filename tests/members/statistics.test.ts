import { beforeEach, expect, inject, test } from 'vitest'
import { connect } from '../made-up-people'
import { setClock, signedInMember, visitor } from './people'
import { book, bookedTrip, cancel, leave, post, postedTrip } from './trips'

// The figures cover everyone's trips, so the trips here are in a year that no other test uses.

const database = inject('database')

beforeEach(async () => {
  const { error } = await connect(database, database.secretKey)
    .from('trips')
    .delete()
    .gte('departs_at', '2031-01-01')
    .lt('departs_at', '2032-01-01')
  if (error) throw error
  setClock('2031-01-01T06:00:00+01:00')
})

/** What the person running the service sees about the year of these tests. */
async function statistics() {
  const { data, error } = await visitor(database.secretKey).from('statistics').select().like('month', '2031-%')
  if (error) throw error
  return data
}

test('count trips, cancellations and seats by month and direction, newest month first', async () => {
  const [ran, called_off] = await Promise.all([
    bookedTrip({ day: '2031-01-10', seats: 3 }),
    bookedTrip({ day: '2031-01-11', seats: 4 }),
    postedTrip({ day: '2031-01-12', seats: 2 }),
    postedTrip({ day: '2031-01-12', seats: 1, direction: 'from_nyborg' }),
    postedTrip({ day: '2031-02-03', seats: 8 }),
  ])
  await book(called_off.passenger, ran.id)
  await cancel(called_off.driver, called_off.id)

  setClock('2031-03-01T12:00:00+01:00')
  // Exactly these columns, so that nothing about who travelled, or from where, is added without a thought.
  expect(await statistics()).toEqual([
    { month: '2031-02', direction: 'to_nyborg', trips_posted: 1, trips_cancelled: 0, seats_offered: 8, seats_booked: 0, trips_with_passengers: 0 },
    { month: '2031-01', direction: 'from_nyborg', trips_posted: 1, trips_cancelled: 0, seats_offered: 1, seats_booked: 0, trips_with_passengers: 0 },
    { month: '2031-01', direction: 'to_nyborg', trips_posted: 3, trips_cancelled: 1, seats_offered: 5, seats_booked: 2, trips_with_passengers: 1 },
  ])
})

test('count a trip once it has departed, in the month it had in Denmark', async () => {
  // In UTC, this is still January.
  await postedTrip({ day: '2031-02-01', departure: '00:10' })

  setClock('2031-02-01T00:09:00+01:00')
  expect(await statistics()).toEqual([])

  setClock('2031-02-01T00:10:00+01:00')
  expect(await statistics()).toMatchObject([{ month: '2031-02', trips_posted: 1 }])
})

test('do not count the seat of a passenger who left', async () => {
  const { id, passenger } = await bookedTrip({ day: '2031-01-10' })
  await leave(passenger, id)

  setClock('2031-01-11T12:00:00+01:00')
  expect(await statistics()).toMatchObject([{ seats_booked: 0 }])
})

test('stay the same when the people on a trip delete their accounts', async () => {
  const { driver, passenger } = await bookedTrip({ day: '2031-01-10' })
  setClock('2031-01-11T12:00:00+01:00')
  const before = await statistics()
  expect(before).toMatchObject([{ trips_posted: 1, trips_cancelled: 0, seats_booked: 1 }])

  for (const person of [driver, passenger]) {
    const { error } = await person.rpc('delete_my_account')
    if (error) throw error
  }

  expect(await statistics()).toEqual(before)
})

test('can not be read by members or visitors', async () => {
  const member = await signedInMember()
  await post(member, { day: '2031-01-10' })

  for (const person of [visitor(), member]) {
    expect((await person.from('statistics').select()).error?.code).toBe('42501')
  }
})
