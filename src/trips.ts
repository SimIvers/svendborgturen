import { useCallback, useEffect, useRef, useState } from 'react'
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
  /** Empty until 24 hours before departure. */
  phone: string
  /** If not, someone must call or text them. */
  gets_notifications: boolean
}

export interface TripIDrive extends Trip {
  house_number: string
  seats: number
  passengers: Person[]
}

export interface TripIJoined extends Trip {
  /** Empty until 24 hours before departure, like the driver's phone number. */
  house_number: string
  driver_name: string
  driver_phone: string
  driver_gets_notifications: boolean
  /** Only their names. Passengers can't see how to reach each other. */
  other_passengers: string[]
}

/** A trip that was cancelled, for the driver and everyone who was on it. */
export interface CancelledTrip extends Trip {
  house_number: string
  is_mine: boolean
  /** What the driver wrote. */
  message: string | null
  /** The passengers if the member drives, and otherwise only the driver. Empty if they have deleted their accounts. */
  contacts: Person[]
  /** Only their names, and empty for the driver. */
  other_passengers: string[]
}

/** Something that happened on a trip the member is on, or was on. */
export interface TripNews extends Omit<Trip, 'id'> {
  id: number
  trip_id: string
  kind: 'booked' | 'left' | 'changed' | 'cancelled'
  /** Empty if they have deleted their account. */
  driver_name: string
  /** Who booked or left. Empty if they have deleted their account. */
  passenger_name: string | null
  /** What someone wrote when they left or cancelled. */
  message: string | null
  /** Whether the new time overlaps another of the member's trips. */
  overlaps: boolean
}

/** How to reach the driver of a trip the member has joined. */
export const driverOf = (trip: TripIJoined): Person => ({
  name: trip.driver_name,
  phone: trip.driver_phone,
  gets_notifications: trip.driver_gets_notifications,
})

interface Views {
  upcoming_trips: UpcomingTrip
  trips_i_drive: TripIDrive
  trips_i_joined: TripIJoined
  cancelled_trips: CancelledTrip
  my_trip_news: TripNews
}

/**
 * How often the lists are fetched again while the app is on the screen, in milliseconds. Often enough that a booking
 * seems to show up by itself, and seldom enough for what the free database plan may send in a month.
 */
const updateEvery = 10_000

/**
 * The trips in one of the database's views, soonest first. The list is fetched again every few seconds and when the
 * member returns to the app, so that it shows what others have booked, changed and cancelled.
 */
export function useTrips<View extends keyof Views>(view: View) {
  const [trips, setTrips] = useState<Views[View][]>()
  const [problem, setProblem] = useState<Problem>()

  // Answers can arrive in another order than they were asked for. An older one must not replace a newer one.
  const lastAsked = useRef(0)
  const lastShown = useRef(0)

  const load = useCallback(async () => {
    const asked = ++lastAsked.current
    const { data, error, status } = await supabase.from(view).select().order('departs_at').retry(false)
    if (asked < lastShown.current) return
    lastShown.current = asked
    if (error) return setProblem(problemFrom({ ...error, status }))
    setProblem(undefined)
    setTrips(data)
  }, [view])

  useEffect(() => {
    load()
    const refresh = () => {
      if (!document.hidden) load()
    }
    const timer = setInterval(refresh, updateEvery)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [load])

  return { trips, problem, load }
}
