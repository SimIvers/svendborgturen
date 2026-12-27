import { useId, useState } from 'react'
import { Link } from 'react-router'
import { BookTrip } from './BookTrip'
import { Calendar } from './Calendar'
import { LoadProblem } from './Form'
import { CalendarIcon, CheckIcon, WheelIcon } from './icons'
import { text } from './text'
import { dayName, dayOf, dayTitle } from './time'
import { DirectionChoice, Driver, NoTrips, Seats, Stops, TripsTitle } from './TripParts'
import { useTrips, type Direction, type UpcomingTrip } from './trips'

export function FindTrips() {
  const { trips, problem, load } = useTrips('upcoming_trips')
  const [direction, setDirection] = useState<Direction>('to_nyborg')
  /** Undefined for all days. */
  const [chosenDay, setChosenDay] = useState<string>()
  const [isChoosing, setIsChoosing] = useState(false)
  /** The trip the member is about to book. */
  const [booking, setBooking] = useState<UpcomingTrip>()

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
      {problem && <LoadProblem problem={problem} onRetry={load} />}
      {shown.map(([day, trips]) => (
        <Day key={day} title={dayTitle(day)} trips={trips} onBook={setBooking} />
      ))}
      {trips && !shown.length && (
        <NoTrips title={chosenDay ? text.findTrips.noneThatDay : text.findTrips.none}>{text.findTrips.noneHelp}</NoTrips>
      )}
    </main>
  )
}

interface DayProps {
  title: string
  trips: UpcomingTrip[]
  onBook: (trip: UpcomingTrip) => void
}

function Day({ title, trips, onBook }: DayProps) {
  const id = useId()
  return (
    <section className="trip-list" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {trips.map((trip) => (
        <TripCard key={trip.id} trip={trip} onBook={() => onBook(trip)} />
      ))}
    </section>
  )
}

function TripCard({ trip, onBook }: { trip: UpcomingTrip; onBook: () => void }) {
  const isOn = trip.is_mine || trip.is_booked
  const isFull = !isOn && trip.seats_left === 0
  return (
    <article className={isFull ? 'trip full' : 'trip'}>
      <Stops trip={trip} place={`${trip.street}, ${trip.town}`} />
      <Driver name={trip.driver_name} />
      <div className="trip-bottom">
        <Seats count={trip.seats_left} />
        {isOn && (
          <Link to="/mine-ture" className="button secondary small">
            {trip.is_mine ? <WheelIcon /> : <CheckIcon />}
            {trip.is_mine ? text.trip.mine : text.trip.booked}
          </Link>
        )}
        {isFull && <p className="full-mark">{text.trip.full}</p>}
        {!isOn && !isFull && (
          <button type="button" className="button small" onClick={onBook}>
            {text.trip.book}
          </button>
        )}
      </div>
    </article>
  )
}
