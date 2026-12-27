import { useId, useState } from 'react'
import { Link } from 'react-router'
import { Calendar } from './Calendar'
import { LoadProblem } from './Form'
import { CalendarIcon, WheelIcon } from './icons'
import { text } from './text'
import { dayName, dayOf, dayTitle } from './time'
import { DirectionChoice, NoTrips, Seats, Stops, TripsTitle } from './TripParts'
import { useTrips, type Direction, type UpcomingTrip } from './trips'

export function FindTrips() {
  const { trips, problem, load } = useTrips('upcoming_trips')
  const [direction, setDirection] = useState<Direction>('to_nyborg')
  /** Undefined for all days. */
  const [chosenDay, setChosenDay] = useState<string>()
  const [isChoosing, setIsChoosing] = useState(false)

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
      {problem && <LoadProblem problem={problem} onRetry={load} />}
      {shown.map(([day, trips]) => (
        <Day key={day} title={dayTitle(day)} trips={trips} />
      ))}
      {trips && !shown.length && (
        <NoTrips title={chosenDay ? text.findTrips.noneThatDay : text.findTrips.none}>{text.findTrips.noneHelp}</NoTrips>
      )}
    </main>
  )
}

function Day({ title, trips }: { title: string; trips: UpcomingTrip[] }) {
  const id = useId()
  return (
    <section className="trip-list" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {trips.map((trip) => (
        <article key={trip.id} className="trip">
          <Stops trip={trip} place={`${trip.street}, ${trip.town}`} />
          <p className="driver">
            <span>{text.trip.driver}</span>
            {trip.driver_name}
          </p>
          <div className="trip-bottom">
            <Seats count={trip.seats_left} />
            {trip.is_mine && (
              <Link to="/mine-ture" className="button secondary small">
                <WheelIcon />
                {text.trip.mine}
              </Link>
            )}
          </div>
        </article>
      ))}
    </section>
  )
}
