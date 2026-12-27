import { inject } from 'vitest'
import { address, connect, madeUpName } from '../made-up-people'
import { signedInMember } from './people'

export type Person = Awaited<ReturnType<typeof signedInMember>>

export const trip = { direction: 'to_nyborg', day: '2027-01-04', departure: '07:30', ...address, seats: 3 }

export const post = (person: Person, changes: object = {}) => person.rpc('post_trip', { ...trip, ...changes })

/** The trips by one driver that this person finds, soonest first. */
export const find = (person: Person, driver: string) =>
  person.from('upcoming_trips').select().eq('driver_name', driver).order('departs_at')

export const drives = (person: Person) => person.from('trips_i_drive').select().order('departs_at')

export const book = (person: Person, trip_id: string, changes: object = {}) => person.rpc('book_seat', { trip_id, ...changes })

export const leave = (person: Person, trip_id: string, message?: string | null) =>
  person.rpc('leave_trip', { trip_id, message })

const { direction: _, ...posted } = trip

/** Changes a trip that was posted as `trip`. What isn't mentioned stays as it was. */
export const change = (person: Person, trip_id: string, changes: object = {}) =>
  person.rpc('change_trip', { trip_id, ...posted, ...changes })

export const cancel = (person: Person, trip_id: string, message?: string | null) =>
  person.rpc('cancel_trip', { trip_id, message })

/** The cancelled trips that this person drives or was a passenger on, soonest first. */
export const cancelled = (person: Person) => person.from('cancelled_trips').select().order('departs_at')

/** The trips that this person is a passenger on, soonest first. */
export const joined = (person: Person) => person.from('trips_i_joined').select().order('departs_at')

/** A new driver with one posted trip. */
export async function postedTrip(changes: object = {}) {
  const name = madeUpName()
  const driver = await signedInMember(name)
  const { error } = await post(driver, changes)
  if (error) throw error
  const [{ id }] = (await drives(driver)).data!
  return { id: id as string, name, driver }
}

/** A new member with a phone number of their own, and what others may or may not see of them. */
export async function memberWithContactDetails(phone: string) {
  const name = madeUpName()
  const person = await signedInMember(name)
  const { error } = await person.rpc('update_my_profile', { name, phone })
  if (error) throw error
  const { data } = await person.auth.getUser()
  return { person, name, phone, email: data.user!.email! }
}

/** What is saved about people leaving a trip and about cancelling it. Members can't read it, so this uses the owner's key. */
export async function savedNews(trip_id: string) {
  const database = inject('database')
  const { data, error } = await connect(database, database.secretKey)
    .from('trip_news')
    .select('kind, message')
    .eq('trip_id', trip_id)
    .in('kind', ['left', 'cancelled'])
    .order('id')
  if (error) throw error
  return data
}

/** A trip with one passenger. */
export async function bookedTrip(changes: object = {}) {
  const [trip, passenger] = await Promise.all([postedTrip(changes), signedInMember()])
  const { error } = await book(passenger, trip.id)
  if (error) throw error
  return { ...trip, passenger }
}
