import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { addressText } from './addresses'
import { LoadProblem } from './Form'
import { SeatIcon, WheelIcon } from './icons'
import { text } from './text'
import { dayName, dayOf, dayTitle, timeOf } from './time'
import { Contact, MapLink, NoTrips, Seats, Stops, TripsTitle } from './TripParts'
import { useTrips, type TripIDrive, type TripIJoined } from './trips'

export function MyTrips() {
  const driving = useTrips('trips_i_drive')
  const joined = useTrips('trips_i_joined')
  const problem = driving.problem ?? joined.problem
  const { saved } = (useLocation().state ?? {}) as { saved?: string }
  return (
    <main className="screen trips my-trips" aria-busy={!(driving.trips && joined.trips) && !problem}>
      <TripsTitle>{text.tabs.myTrips}</TripsTitle>
      <p role="status" className="saved">
        {saved}
      </p>
      {problem && (
        <LoadProblem
          problem={problem}
          onRetry={() => {
            driving.load()
            joined.load()
          }}
        />
      )}
      {driving.trips && (
        <Section id="driving" icon={<WheelIcon />} title={text.myTrips.driving} empty={text.myTrips.notDriving}>
          {driving.trips.map((trip) => (
            <DrivingCard key={trip.id} trip={trip} />
          ))}
        </Section>
      )}
      {joined.trips && (
        <Section id="joined" icon={<SeatIcon />} title={text.myTrips.joined} empty={text.myTrips.notJoined}>
          {joined.trips.map((trip) => (
            <JoinedCard key={trip.id} trip={trip} />
          ))}
        </Section>
      )}
    </main>
  )
}

interface SectionProps {
  id: string
  icon: ReactNode
  title: string
  /** Shown when there are no trips. */
  empty: string
  children: ReactNode[]
}

function Section({ id, icon, title, empty, children }: SectionProps) {
  return (
    <section className="trip-list" aria-labelledby={id}>
      <h2 id={id} className="with-icon">
        {icon}
        {title}
      </h2>
      {children.length ? children : <NoTrips>{empty}</NoTrips>}
    </section>
  )
}

function DrivingCard({ trip }: { trip: TripIDrive }) {
  const day = dayOf(trip.departs_at)
  const hasDeparted = new Date(trip.departs_at).getTime() <= Date.now()
  return (
    <article className="trip driving">
      <div className="trip-top">
        <h3>{dayTitle(day)}</h3>
        {!hasDeparted && (
          <Link
            to={`/mine-ture/${trip.id}/aendr`}
            className="text-button"
            aria-label={text.changeTrip.linkTo(dayName(day), timeOf(trip.departs_at))}
          >
            {text.changeTrip.link}
          </Link>
        )}
      </div>
      <Stops trip={trip} place={addressText(trip)} />
      <div className="trip-bottom">
        <Seats count={trip.seats - trip.passengers.length} />
        <MapLink address={trip} />
      </div>
      {trip.passengers.length > 0 && (
        <ul className="passengers" aria-label={text.trip.passengers}>
          {trip.passengers.map((person) => (
            <li key={person.email}>
              <Contact person={person} />
            </li>
          ))}
        </ul>
      )}
    </article>
  )
}

function JoinedCard({ trip }: { trip: TripIJoined }) {
  const driver = { name: trip.driver_name, phone: trip.driver_phone, email: trip.driver_email }
  return (
    <article className="trip">
      <h3>{dayTitle(dayOf(trip.departs_at))}</h3>
      <Stops trip={trip} place={addressText(trip)} />
      <Contact person={driver} role={text.trip.driver} />
      <div className="trip-bottom">
        <p className="others">{text.myTrips.others(trip.other_passengers)}</p>
        <MapLink address={trip} />
      </div>
    </article>
  )
}
