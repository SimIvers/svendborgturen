import { useId, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { addressText, mapLink, type Address } from './addresses'
import { HouseIcon, PhoneIcon, PlaceIcon, PlusIcon, SeatIcon, SmsIcon, TrainIcon } from './icons'
import { Logo } from './Logo'
import { text } from './text'
import { dayOf, dayTitle, timeOf } from './time'
import type { Direction, Person, Trip } from './trips'

/** The title of a tab with trips, and the way to offer one. */
export function TripsTitle({ children }: { children: string }) {
  const { pathname } = useLocation()
  return (
    <header>
      <title>{`${children} · ${text.appName}`}</title>
      <Logo />
      <div className="title-row">
        <h1>{children}</h1>
        <Link to="/tilbyd-tur" state={{ from: pathname }} className="button small">
          <PlusIcon />
          {text.offerTrip.link}
        </Link>
      </div>
    </header>
  )
}

/** Which way a trip goes, and the day. The picture tells the two directions apart at a glance. */
export function TripHeading({ trip }: { trip: Trip }) {
  return (
    <h3 className="trip-heading">
      {trip.direction === 'to_nyborg' ? <TrainIcon /> : <HouseIcon />}
      <span>
        <span className="trip-direction">{text.direction[trip.direction]}</span>{' '}
        <span className="trip-day">{dayTitle(dayOf(trip.departs_at))}</span>
      </span>
    </h3>
  )
}

/** Departure and arrival, joined by a line. `place` is the end that isn't Nyborg station. */
export function Stops({ trip, place }: { trip: Trip; place: string }) {
  const [street, town] = place.split(/(?=\d{4} )/)
  const address = (
    <>
      {street}
      {town && <span className="town">{town}</span>}
    </>
  )
  const [from, to] = trip.direction === 'to_nyborg' ? [address, text.station] : [text.station, address]
  return (
    <ol className="stops">
      <li>
        <time dateTime={trip.departs_at}>{timeOf(trip.departs_at)}</time>
        <span>{from}</span>
      </li>
      <li>
        <time dateTime={trip.arrives_at}>{text.trip.around(timeOf(trip.arrives_at))}</time>
        <span>{to}</span>
      </li>
    </ol>
  )
}

export function Seats({ count }: { count: number }) {
  return (
    <p className="seats">
      <SeatIcon />
      {text.trip.seats(count)}
    </p>
  )
}

export function MapLink({ address }: { address: Address }) {
  return (
    <a
      href={mapLink(address)}
      target="_blank"
      rel="noopener noreferrer"
      className="icon-button outlined"
      aria-label={text.trip.map(addressText(address))}
    >
      <PlaceIcon />
    </a>
  )
}

export function Driver({ name }: { name: string }) {
  return (
    <p className="driver">
      <span>{text.trip.driver}</span>
      {name}
    </p>
  )
}

interface ContactProps {
  person: Person
  role?: string
  /** Leave out that they get no notifications, where that has just been said. */
  hideMark?: boolean
}

/** Someone on the same trip, with buttons to call and text them. */
export function Contact({ person, role, hideMark }: ContactProps) {
  // Phones don't understand spaces in a link.
  const number = person.phone.replace(/[^0-9+]/g, '')
  return (
    <div className="contact">
      <div>
        {role && <p className="role">{role}</p>}
        <p className="name">{person.name}</p>
        <p>{person.phone}</p>
        {!person.gets_notifications && !hideMark && <p>{text.withoutNotifications.mark}</p>}
      </div>
      <a href={`tel:${number}`} className="icon-button outlined" aria-label={text.trip.call(person.name)}>
        <PhoneIcon />
      </a>
      <a href={`sms:${number}`} className="icon-button outlined" aria-label={text.trip.sms(person.name)}>
        <SmsIcon />
      </a>
    </div>
  )
}

/** Close to departure, a message may not be seen in time. This gives the reason, and the people to call. */
export function CallAsWell({ people, children }: { people: Person[]; children: string }) {
  return (
    <>
      <p role="note" className="note urgent">
        {children}
      </p>
      {people.map((person, index) => (
        <Contact key={index} person={person} />
      ))}
    </>
  )
}

/** After a change: the people who won't hear about it unless the member calls or texts them. */
export function TellYourself({ people }: { people: Person[] }) {
  const id = useId()
  const unreached = people.filter((person) => !person.gets_notifications)
  if (!unreached.length) return
  return (
    <section className="note urgent tell-yourself" aria-labelledby={id}>
      <h2 id={id}>{text.withoutNotifications.title}</h2>
      <p>{text.withoutNotifications.explanation(unreached.map(({ name }) => name))}</p>
      {unreached.map((person, index) => (
        <Contact key={index} person={person} hideMark />
      ))}
    </section>
  )
}

const directions: Direction[] = ['to_nyborg', 'from_nyborg']

/** The choice between the two directions. In a form, the value is sent as `direction`. */
export function DirectionChoice({ value, onChange }: { value: Direction; onChange: (value: Direction) => void }) {
  return (
    <fieldset className="direction">
      <legend className="visually-hidden">{text.direction.label}</legend>
      {directions.map((direction) => (
        <label key={direction}>
          <input
            type="radio"
            name="direction"
            value={direction}
            checked={direction === value}
            onChange={() => onChange(direction)}
          />
          {text.direction[direction]}
        </label>
      ))}
    </fieldset>
  )
}

/** Stands where the trips will be. It only shows if fetching them takes a moment. */
export function LoadingTrips() {
  return (
    <div className="loading-trips" aria-hidden="true" data-testid="loading-trips">
      <div />
      <div />
    </div>
  )
}

/** Shown when a list of trips is empty. */
export function NoTrips({ title, extra, children }: { title?: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <div className="no-trips">
      {title && <h2>{title}</h2>}
      <p>{children}</p>
      {extra}
    </div>
  )
}
