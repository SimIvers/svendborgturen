import { useState } from 'react'
import { useNavigate } from 'react-router'
import { ProblemText } from './Form'
import { isUnanswered, longestWait, problemFrom } from './problems'
import { Sheet } from './Sheet'
import { supabase } from './supabase'
import { text, type Problem } from './text'
import { dayName, dayOf, isSoon, timeOf } from './time'
import { Driver, Stops, TripHeading } from './TripParts'
import type { UpcomingTrip } from './trips'

interface BookTripProps {
  trip: UpcomingTrip
  /** Called when the trip turned out to be different from what the list shows. */
  onRefused: () => void
  onClose: () => void
}

/** Asks the member to confirm before a seat is booked. Show it only while it is open. */
export function BookTrip({ trip: chosen, onRefused, onClose }: BookTripProps) {
  const navigate = useNavigate()
  // What the member is looking at. It changes only when they are told so.
  const [trip, setTrip] = useState(chosen)
  const [isChanged, setIsChanged] = useState(false)
  const [problem, setProblem] = useState<Problem>()
  /** When a member who has booked with many drivers can book with a new one. */
  const [canBookAgain, setCanBookAgain] = useState<string>()
  const [busy, setBusy] = useState(false)
  // The database decides. It may say that it is time even if the phone's clock doesn't.
  const [databaseSaysSoon, setDatabaseSaysSoon] = useState(false)
  const mustContactDriver = databaseSaysSoon || isSoon(trip.departs_at)

  /** The driver has just changed the trip. The member must see the new time and place before they book. */
  async function showChanges() {
    const { data, error, status } = await supabase
      .from('upcoming_trips')
      .select()
      .eq('id', trip.id)
      .retry(false)
      .abortSignal(AbortSignal.timeout(longestWait))
      .maybeSingle()
    if (error) return setProblem(problemFrom({ ...error, status }))
    onRefused()
    if (!data) return setProblem('trip_not_found')
    setProblem(undefined)
    setTrip(data)
    setIsChanged(true)
    setDatabaseSaysSoon(false)
  }

  async function book() {
    if (busy) return
    setBusy(true)
    const { error, status } = await supabase
      .rpc('book_seat', {
        trip_id: trip.id,
        will_contact_driver: mustContactDriver,
        seen_departs_at: trip.departs_at,
        seen_street: trip.street,
        seen_town: trip.town,
      })
      .abortSignal(AbortSignal.timeout(longestWait))
    if (error?.message === 'trip_changed') await showChanges()
    setBusy(false)
    if (error?.message === 'trip_changed') return
    // If the answer to the first try got lost, this is how we learn that it worked.
    const firstTryWorked = error?.message === 'already_booked' && isUnanswered(problem)
    if (!error || firstTryWorked) {
      const saved = mustContactDriver ? text.bookTrip.savedContactDriver : text.bookTrip.saved
      return navigate('/mine-ture', { state: { saved, tellAbout: trip.id } })
    }
    if (error.message === 'contact_needed') {
      setProblem(undefined)
      return setDatabaseSaysSoon(true)
    }
    if (error.message === 'too_many_drivers') setCanBookAgain(error.details)
    setProblem(problemFrom({ ...error, status }))
    onRefused()
  }

  return (
    <Sheet label={text.bookTrip.title} onClose={onClose} locked={busy}>
      {(close) => (
        <>
          <h2>{text.bookTrip.title}</h2>
          <TripHeading trip={trip} />
          <Stops trip={trip} place={`${trip.street}, ${trip.town}`} />
          <Driver name={trip.driver_name} />
          {isChanged && !problem && (
            <p role="alert" className="note urgent">
              {text.bookTrip.changed}
            </p>
          )}
          {!mustContactDriver && <p className="help">{text.bookTrip.tellsDriver}</p>}
          <p className="help">{text.bookTrip.whoSees}</p>
          {mustContactDriver && !problem && (
            <p role="alert" className="note urgent">
              {text.bookTrip.contactDriver}
            </p>
          )}
          <div className="actions">
            {problem && <ProblemText problem={problem} />}
            {canBookAgain && <p>{text.bookTrip.canBookAgain(dayName(dayOf(canBookAgain)), timeOf(canBookAgain))}</p>}
            {!problem || isUnanswered(problem) ? (
              <>
                <button type="button" className="button" aria-disabled={busy} onClick={book}>
                  {mustContactDriver ? text.bookTrip.submitAndContact : text.bookTrip.submit}
                </button>
                <button type="button" className="button secondary" disabled={busy} onClick={close}>
                  {text.bookTrip.cancel}
                </button>
              </>
            ) : (
              <button type="button" className="button secondary" onClick={close}>
                {text.close}
              </button>
            )}
          </div>
        </>
      )}
    </Sheet>
  )
}
