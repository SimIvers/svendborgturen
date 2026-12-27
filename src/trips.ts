import { useCallback, useEffect, useState } from 'react'
import { problemFrom } from './problems'
import { supabase } from './supabase'
import type { Problem } from './text'

export type Direction = 'to_nyborg' | 'from_nyborg'

export interface Trip {
  id: string
  direction: Direction
  departs_at: string
  arrives_at: string
  street: string
  town: string
}

/** What every member can see of a trip. */
export interface UpcomingTrip extends Trip {
  driver_name: string
  seats_left: number
  is_mine: boolean
  is_booked: boolean
}

/** Someone on the same trip, and how to reach them. */
export interface Person {
  name: string
  phone: string
  email: string
}

export interface TripIDrive extends Trip {
  house_number: string
  seats: number
  passengers: Person[]
}

export interface TripIJoined extends Trip {
  house_number: string
  driver_name: string
  driver_phone: string
  driver_email: string
  /** Only their names. Passengers can't see how to reach each other. */
  other_passengers: string[]
}

/** A trip that was cancelled, for the driver and everyone who was on it. */
export interface CancelledTrip extends Trip {
  house_number: string
  is_mine: boolean
  /** What the driver wrote. */
  message: string | null
  /** The passengers if the member drives, and otherwise only the driver. */
  contacts: Person[]
  /** Only their names, and empty for the driver. */
  other_passengers: string[]
}

/** How to reach the driver of a trip the member has joined. */
export const driverOf = (trip: TripIJoined): Person => ({
  name: trip.driver_name,
  phone: trip.driver_phone,
  email: trip.driver_email,
})

interface Views {
  upcoming_trips: UpcomingTrip
  trips_i_drive: TripIDrive
  trips_i_joined: TripIJoined
  cancelled_trips: CancelledTrip
}

const minute = 60_000

/**
 * The trips in one of the database's views, soonest first. The list is fetched again every minute and when the member
 * returns to the app, so that departed trips disappear and new ones show up.
 */
export function useTrips<View extends keyof Views>(view: View) {
  const [trips, setTrips] = useState<Views[View][]>()
  const [problem, setProblem] = useState<Problem>()

  const load = useCallback(async () => {
    const { data, error, status } = await supabase.from(view).select().order('departs_at').retry(false)
    if (error) return setProblem(problemFrom({ ...error, status }))
    setProblem(undefined)
    setTrips(data)
  }, [view])

  useEffect(() => {
    load()
    const refresh = () => {
      if (!document.hidden) load()
    }
    const timer = setInterval(refresh, minute)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [load])

  return { trips, problem, load }
}
