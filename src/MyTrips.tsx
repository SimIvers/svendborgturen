import { useLocation } from 'react-router'
import { addressText, mapLink } from './addresses'
import { LoadProblem } from './Form'
import { PlaceIcon, WheelIcon } from './icons'
import { text } from './text'
import { dayOf, dayTitle } from './time'
import { NoTrips, Seats, Stops, TripsTitle } from './TripParts'
import { useTrips, type TripIDrive } from './trips'

export function MyTrips() {
  const { trips, problem, load } = useTrips('trips_i_drive')
  const { saved } = (useLocation().state ?? {}) as { saved?: string }
  return (
    <main className="screen trips" aria-busy={!trips && !problem}>
      <TripsTitle>{text.tabs.myTrips}</TripsTitle>
      <p role="status" className="saved">
        {saved}
      </p>
      {problem && <LoadProblem problem={problem} onRetry={load} />}
      {trips && (
        <section className="trip-list" aria-labelledby="driving">
          <h2 id="driving" className="with-icon">
            <WheelIcon />
            {text.myTrips.driving}
          </h2>
          {trips.map((trip) => (
            <TripCard key={trip.id} trip={trip} />
          ))}
          {!trips.length && <NoTrips>{text.myTrips.notDriving}</NoTrips>}
        </section>
      )}
    </main>
  )
}

function TripCard({ trip }: { trip: TripIDrive }) {
  const address = addressText(trip)
  return (
    <article className="trip driving">
      <h3>{dayTitle(dayOf(trip.departs_at))}</h3>
      <Stops trip={trip} place={address} />
      <div className="trip-bottom">
        <Seats count={trip.seats} />
        <a
          href={mapLink(trip)}
          target="_blank"
          rel="noopener noreferrer"
          className="icon-button outlined"
          aria-label={text.trip.map(address)}
        >
          <PlaceIcon />
        </a>
      </div>
    </article>
  )
}
