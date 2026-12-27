import { useEffect, useId, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { BookTrip } from './BookTrip'
import { Calendar } from './Calendar'
import { LoadProblem } from './Form'
import { CalendarIcon, CheckIcon, WheelIcon } from './icons'
import { AlertsOffer, LastStep } from './NotificationParts'
import { text } from './text'
import { dayName, dayOf, dayTitle } from './time'
import { NewsList, useNews } from './TripNews'
import { DirectionChoice, Driver, LoadingTrips, NoTrips, Seats, Stops, TripsTitle } from './TripParts'
import { useTrips, type Direction, type UpcomingTrip } from './trips'
import { useNotifications } from './useNotifications'

export function FindTrips() {
  const { trips, problem, load } = useTrips('upcoming_trips')
  const [direction, setDirection] = useState<Direction>('to_nyborg')
  /** Undefined for all days. */
  const [chosenDay, setChosenDay] = useState<string>()
  const [isChoosing, setIsChoosing] = useState(false)
  /** The trip the member is about to book. */
  const [booking, setBooking] = useState<UpcomingTrip>()

  const notifications = useNotifications()
  const { unseen } = useNews()
  const { target, isGone } = useTargetTrip(trips, load, (trip) => {
    setDirection(trip.direction)
    setChosenDay(undefined)
    setBooking(undefined)
  })

  const byDay = new Map<string, UpcomingTrip[]>()
  for (const trip of trips ?? []) {
    if (trip.direction !== direction) continue
    const day = dayOf(trip.departs_at)
    byDay.set(day, [...(byDay.get(day) ?? []), trip])
  }
  const shown = [...byDay].filter(([day]) => !chosenDay || day === chosenDay)

  return (
    <main className="screen trips" aria-busy={!trips && !problem}>
      <TripsTitle>{text.tabs.findTrips}</TripsTitle>
      <NewsList news={unseen} />
      <div className="filters">
        <DirectionChoice value={direction} onChange={setDirection} />
        <div className="day-choice">
          <button type="button" className="pill" aria-pressed={!chosenDay} onClick={() => setChosenDay(undefined)}>
            {text.findTrips.allDays}
          </button>
          <button type="button" className="pill" aria-pressed={!!chosenDay} onClick={() => setIsChoosing(true)}>
            <CalendarIcon />
            {chosenDay ? dayName(chosenDay) : text.calendar.title}
          </button>
        </div>
      </div>
      {isChoosing && (
        <Calendar
          chosen={chosenDay}
          marked={new Set(byDay.keys())}
          onPick={setChosenDay}
          onClose={() => setIsChoosing(false)}
        />
      )}
      {booking && <BookTrip trip={booking} onRefused={load} onClose={() => setBooking(undefined)} />}
      {isGone && (
        <p role="status" className="note">
          {text.findTrips.gone}
        </p>
      )}
      <LastStep notifications={notifications} />
      {problem && <LoadProblem problem={problem} onRetry={load} />}
      {!trips && !problem && <LoadingTrips />}
      {shown.map(([day, trips]) => (
        <Day key={day} title={dayTitle(day)} trips={trips} target={target} onBook={setBooking} />
      ))}
      {trips && !shown.length && (
        <NoTrips title={chosenDay ? text.findTrips.noneThatDay : text.findTrips.none} extra={<AlertsOffer notifications={notifications} />}>
          {text.findTrips.noneHelp}
        </NoTrips>
      )}
    </main>
  )
}

/** Finds the trip in the address, where a notification leads: /find-ture?tur=... */
function useTargetTrip(trips: UpcomingTrip[] | undefined, load: () => void, onFound: (trip: UpcomingTrip) => void) {
  const { search, key } = useLocation()
  const wanted = new URLSearchParams(search).get('tur')
  /** The visit to this screen (key) where the trip was found. */
  const [found, setFound] = useState<string>()
  /** The list as it was when the visit began. It may be older than the trip, if the app was already open. */
  const [before, setBefore] = useState<{ key: string; trips?: UpcomingTrip[] }>()

  useEffect(() => {
    if (!wanted || before?.key === key) return
    setBefore({ key, trips })
    load()
  }, [wanted, key, before, trips, load])

  const trip = trips?.find(({ id }) => id === wanted)
  useEffect(() => {
    if (!trip || found === key) return
    onFound(trip)
    setFound(key)
  })

  return {
    target: found === key ? wanted ?? undefined : undefined,
    // Every time the list is fetched, it is a new one. If fetching failed, we don't know.
    isGone: !!wanted && !trip && found !== key && before?.key === key && trips !== before.trips,
  }
}

interface DayProps {
  title: string
  trips: UpcomingTrip[]
  target?: string
  onBook: (trip: UpcomingTrip) => void
}

function Day({ title, trips, target, onBook }: DayProps) {
  const id = useId()
  return (
    <section className="trip-list" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {trips.map((trip) => (
        <TripCard key={trip.id} trip={trip} isTarget={trip.id === target} onBook={() => onBook(trip)} />
      ))}
    </section>
  )
}

interface TripCardProps {
  trip: UpcomingTrip
  /** Whether a notification led to this trip. */
  isTarget: boolean
  onBook: () => void
}

function TripCard({ trip, isTarget, onBook }: TripCardProps) {
  const card = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!isTarget) return
    card.current?.scrollIntoView({ block: 'center' })
    card.current?.focus({ preventScroll: true })
  }, [isTarget])

  const isOn = trip.is_mine || trip.is_booked
  const isFull = !isOn && trip.seats_left === 0
  return (
    <article ref={card} tabIndex={-1} className={`trip${isFull ? ' full' : ''}${isTarget ? ' target' : ''}`}>
      {isFull && (
        <div className="trip-top">
          <Seats count={trip.seats_left} />
          <p className="mark">{text.trip.full}</p>
        </div>
      )}
      <Stops trip={trip} place={`${trip.street}, ${trip.town}`} />
      <Driver name={trip.driver_name} />
      {!isFull && (
        <div className="trip-bottom">
          <Seats count={trip.seats_left} />
          {isOn && (
            <Link to="/mine-ture" className="button secondary small">
              {trip.is_mine ? <WheelIcon /> : <CheckIcon />}
              {trip.is_mine ? text.trip.mine : text.trip.booked}
            </Link>
          )}
          {!isOn && (
            <button type="button" className="button small" onClick={onBook}>
              {text.trip.book}
            </button>
          )}
        </div>
      )}
    </article>
  )
}
