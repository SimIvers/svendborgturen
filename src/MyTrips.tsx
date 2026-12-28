import { useEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Link, useLocation, useNavigate } from 'react-router'
import { addressText } from './addresses'
import { CancelTrip } from './CancelTrip'
import { LoadProblem } from './Form'
import { SeatIcon, WheelIcon } from './icons'
import { LeaveTrip } from './LeaveTrip'
import { text } from './text'
import { dayName, dayOf, hasDeparted, timeOf } from './time'
import { NotificationRisk } from './NotificationParts'
import { useTabContext } from './NotificationReminder'
import { NewsList, useNews, useNewsToRead } from './TripNews'
import { Contact, LoadingTrips, MapLink, NoTrips, ReportLink, Seats, Stops, TellYourself, TripHeading, TripsTitle } from './TripParts'
import { driverOf, useTrips, type CancelledTrip, type Person, type Trip, type TripIDrive, type TripIJoined } from './trips'

export function MyTrips() {
  const driving = useTrips('trips_i_drive')
  const joined = useTrips('trips_i_joined')
  const cancelled = useTrips('cancelled_trips')
  const news = useNews()
  const newsToRead = useNewsToRead()
  const { notifications, isReminded } = useTabContext()
  const lists = [driving, joined, cancelled]
  const problem = [...lists, news].find((list) => list.problem)?.problem
  const loadAll = () => [...lists, news].forEach((list) => list.load())
  const { state, key } = useLocation()
  /** `tellAbout` is the trip that was booked, changed or cancelled. */
  const { saved, tellAbout } = (state ?? {}) as { saved?: string; tellAbout?: string }
  const navigate = useNavigate()
  const status = useRef<HTMLParagraphElement>(null)
  /** The trip the member is about to leave. */
  const [leaving, setLeaving] = useState<TripIJoined>()
  /** The trip the driver is about to cancel. */
  const [cancelling, setCancelling] = useState<TripIDrive>()
  /** The driver of the trip they just left. It is only kept here, because they may not see the number for long. */
  const [leftDriver, setLeftDriver] = useState<Person>()

  // Each visit to this screen has its own key. The lists are fetched when it opens, and here when it is visited again
  // while open: after a trip was left or cancelled, or when a notification is tapped.
  const visit = useRef(key)
  useEffect(() => {
    if (visit.current === key) return
    visit.current = key
    loadAll()
  })

  function done(saved: string, tellAbout?: string) {
    navigate('/mine-ture', { replace: true, state: { saved, tellAbout } })
    // The button that opened the question goes away with the trip, so the focus moves to the answer.
    // The question must be gone first, because nothing behind it can have the focus.
    flushSync(() => {
      setLeaving(undefined)
      setCancelling(undefined)
    })
    status.current?.focus()
  }

  const about = <T extends Trip>(trips?: T[]) => trips?.find(({ id }) => id === tellAbout)
  const bookedTrip = about(joined.trips)
  const peopleToTell =
    saved === text.leaveTrip.saved
      ? leftDriver && [leftDriver]
      : bookedTrip
        ? [driverOf(bookedTrip)]
        : (about(cancelled.trips)?.contacts ?? about(driving.trips)?.passengers)

  // The lists arrive one by one, so a trip that was just cancelled can be in two of them for a moment.
  const isPlanned = (trip: Trip) => !cancelled.trips?.some(({ id }) => id === trip.id)
  // Without the cancelled trips the planned ones can be shown, but not that there are none.
  const canShow = (planned?: Trip[]) => planned && (cancelled.trips || (cancelled.problem && planned.length > 0))

  return (
    <main className="screen trips my-trips" aria-busy={!lists.every((list) => list.trips) && !problem}>
      <TripsTitle>{text.tabs.myTrips}</TripsTitle>
      <p ref={status} tabIndex={-1} role="status" className="saved">
        {saved}
      </p>
      {peopleToTell && <TellYourself people={peopleToTell} />}
      <NewsList news={newsToRead} />
      {lists.some((list) => list.trips?.length) && <NotificationRisk notifications={notifications} isReminded={isReminded} />}
      {leaving && (
        <LeaveTrip
          trip={leaving}
          onLeft={() => {
            setLeftDriver(driverOf(leaving))
            done(text.leaveTrip.saved)
          }}
          onRefused={loadAll}
          onClose={() => setLeaving(undefined)}
        />
      )}
      {cancelling && (
        <CancelTrip
          trip={cancelling}
          onCancelled={() => done(text.cancelTrip.saved, cancelling.id)}
          onRefused={loadAll}
          onClose={() => setCancelling(undefined)}
        />
      )}
      {problem && <LoadProblem problem={problem} onRetry={loadAll} />}
      {!canShow(driving.trips) && !problem && <LoadingTrips />}
      {driving.trips && canShow(driving.trips) && (
        <Section id="driving" icon={<WheelIcon />} title={text.myTrips.driving} empty={text.myTrips.notDriving}>
          {inOrder([
            ...driving.trips.filter(isPlanned).map((trip) => ({
              trip,
              card: <DrivingCard key={trip.id} trip={trip} onCancel={() => setCancelling(trip)} />,
            })),
            ...cancelledCards(cancelled.trips?.filter((trip) => trip.is_mine)),
          ])}
        </Section>
      )}
      {canShow(driving.trips) && !canShow(joined.trips) && !problem && <LoadingTrips />}
      {joined.trips && canShow(joined.trips) && (
        <Section id="joined" icon={<SeatIcon />} title={text.myTrips.joined} empty={text.myTrips.notJoined}>
          {inOrder([
            ...joined.trips.filter(isPlanned).map((trip) => ({
              trip,
              card: <JoinedCard key={trip.id} trip={trip} onLeave={() => setLeaving(trip)} />,
            })),
            ...cancelledCards(cancelled.trips?.filter((trip) => !trip.is_mine)),
          ])}
        </Section>
      )}
    </main>
  )
}

interface TripWithCard {
  trip: Trip
  card: ReactNode
}

const cancelledCards = (trips: CancelledTrip[] = []): TripWithCard[] =>
  trips.map((trip) => ({ trip, card: <CancelledCard key={trip.id} trip={trip} /> }))

/** The cards for planned and cancelled trips together, soonest first. */
const inOrder = (trips: TripWithCard[]) =>
  trips.sort((a, b) => Date.parse(a.trip.departs_at) - Date.parse(b.trip.departs_at)).map(({ card }) => card)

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

function DrivingCard({ trip, onCancel }: { trip: TripIDrive; onCancel: () => void }) {
  const day = dayOf(trip.departs_at)
  const isPlanned = !hasDeparted(trip.departs_at)
  return (
    <article className="trip driving">
      <div className="trip-top">
        <TripHeading trip={trip} />
        {isPlanned && (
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
          {trip.passengers.map((person, index) => (
            <li key={index}>
              <Contact person={person} />
            </li>
          ))}
        </ul>
      )}
      {trip.passengers.some(({ phone }) => !phone) && <p className="help">{text.trip.phonesLater}</p>}
      {isPlanned && (
        <button
          type="button"
          className="button secondary"
          aria-label={text.cancelTrip.openLabel(dayName(day), timeOf(trip.departs_at))}
          onClick={onCancel}
        >
          {text.cancelTrip.open}
        </button>
      )}
      {trip.passengers.length > 0 && <ReportLink trip={trip} />}
    </article>
  )
}

function CancelledCard({ trip }: { trip: CancelledTrip }) {
  const { is_mine, message, contacts, other_passengers } = trip
  const isTooEarly = contacts.some(({ phone }) => !phone)
  return (
    <article className="trip cancelled">
      <div className="trip-top">
        <TripHeading trip={trip} />
        <p className="mark">{text.cancelledTrip.mark}</p>
      </div>
      <Stops trip={trip} place={addressText(trip)} />
      {message && (
        <p className="message">
          <span>{is_mine ? text.cancelledTrip.yourMessage : text.cancelledTrip.driversMessage}</span>
          {message}
        </p>
      )}
      {is_mine && contacts.length > 0 && (
        <>
          <p>
            {contacts.every((person) => person.gets_notifications)
              ? text.cancelledTrip.passengersTold
              : isTooEarly
                ? text.cancelledTrip.passengersToldLater
                : text.cancelledTrip.tellPassengers}
          </p>
          <ul className="passengers" aria-label={text.trip.passengers}>
            {contacts.map((person, index) => (
              <li key={index}>
                <Contact person={person} />
              </li>
            ))}
          </ul>
        </>
      )}
      {!is_mine && contacts.map((person, index) => <Contact key={index} person={person} role={text.trip.driver} />)}
      {isTooEarly && <p className="help">{is_mine ? text.trip.phonesLater : text.trip.detailsLater}</p>}
      {other_passengers.length > 0 && <p className="others">{text.myTrips.others(other_passengers)}</p>}
      {contacts.length > 0 && <ReportLink trip={trip} driver={is_mine ? undefined : contacts[0]!.name} />}
    </article>
  )
}

function JoinedCard({ trip, onLeave }: { trip: TripIJoined; onLeave: () => void }) {
  return (
    <article className="trip">
      <TripHeading trip={trip} />
      <Stops trip={trip} place={addressText(trip)} />
      <Contact person={driverOf(trip)} role={text.trip.driver} />
      <div className="trip-bottom">
        <p className="others">{text.myTrips.others(trip.other_passengers)}</p>
        <MapLink address={trip} />
      </div>
      {!trip.driver_phone && <p className="help">{text.trip.detailsLater}</p>}
      {!hasDeparted(trip.departs_at) && (
        <button type="button" className="button secondary" onClick={onLeave}>
          {text.leaveTrip.open}
        </button>
      )}
      <ReportLink trip={trip} driver={trip.driver_name} />
    </article>
  )
}
