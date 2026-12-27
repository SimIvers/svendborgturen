import { useState } from 'react'
import { useNavigate } from 'react-router'
import { ProblemText } from './Form'
import { problemFrom } from './problems'
import { Sheet } from './Sheet'
import { supabase } from './supabase'
import { text, type Problem } from './text'
import { dayOf, dayTitle, isSoon } from './time'
import { Driver, Stops } from './TripParts'
import type { UpcomingTrip } from './trips'

/** The seat may or may not be booked. After any other problem, trying again would not help. */
const unanswered: Problem[] = ['no_connection', 'unknown']

/** Long enough for a slow connection. After that the member may try again. */
const longestWait = 15_000

interface BookTripProps {
  trip: UpcomingTrip
  /** Called when the trip turned out to be different from what the list shows. */
  onRefused: () => void
  onClose: () => void
}

/** Asks the member to confirm before a seat is booked. Show it only while it is open. */
export function BookTrip({ trip, onRefused, onClose }: BookTripProps) {
  const navigate = useNavigate()
  const [problem, setProblem] = useState<Problem>()
  const [busy, setBusy] = useState(false)
  // The database decides. It may say that it is time even if the phone's clock doesn't.
  const [databaseSaysSoon, setDatabaseSaysSoon] = useState(false)
  const mustContactDriver = databaseSaysSoon || isSoon(trip.departs_at)

  async function book() {
    if (busy) return
    setBusy(true)
    const { error, status } = await supabase
      .rpc('book_seat', { trip_id: trip.id, will_contact_driver: mustContactDriver })
      .abortSignal(AbortSignal.timeout(longestWait))
    setBusy(false)
    // If the answer to the first try got lost, this is how we learn that it worked.
    const firstTryWorked = error?.message === 'already_booked' && problem && unanswered.includes(problem)
    if (!error || firstTryWorked) {
      const saved = mustContactDriver ? text.bookTrip.savedContactDriver : text.bookTrip.saved
      return navigate('/mine-ture', { state: { saved } })
    }
    if (error.message === 'contact_needed') {
      setProblem(undefined)
      return setDatabaseSaysSoon(true)
    }
    setProblem(problemFrom({ ...error, status }))
    onRefused()
  }

  return (
    <Sheet label={text.bookTrip.title} onClose={onClose} locked={busy}>
      {(close) => (
        <>
          <h2>{text.bookTrip.title}</h2>
          <h3>{dayTitle(dayOf(trip.departs_at))}</h3>
          <Stops trip={trip} place={`${trip.street}, ${trip.town}`} />
          <Driver name={trip.driver_name} />
          <p className="help">{text.bookTrip.whoSees}</p>
          {mustContactDriver && !problem && (
            <p role="alert" className="note urgent">
              {text.bookTrip.contactDriver}
            </p>
          )}
          <div className="actions">
            {problem && <ProblemText problem={problem} />}
            {!problem || unanswered.includes(problem) ? (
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
