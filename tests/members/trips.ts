import { address } from '../made-up-people'
import type { signedInMember } from './people'

export type Person = Awaited<ReturnType<typeof signedInMember>>

export const trip = { direction: 'to_nyborg', day: '2027-01-04', departure: '07:30', ...address, seats: 3 }

export const post = (person: Person, changes: object = {}) => person.rpc('post_trip', { ...trip, ...changes })

/** The trips by one driver that this person finds, soonest first. */
export const find = (person: Person, driver: string) =>
  person.from('upcoming_trips').select().eq('driver_name', driver).order('departs_at')

export const drives = (person: Person) => person.from('trips_i_drive').select().order('departs_at')
