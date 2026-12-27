import { ConfirmWithMessage } from './ConfirmWithMessage'
import { supabase } from './supabase'
import { text } from './text'
import { isSoon } from './time'
import { CallAsWell } from './TripParts'
import type { TripIDrive } from './trips'

interface CancelTripProps {
  trip: TripIDrive
  onCancelled: () => void
  onRefused: () => void
  onClose: () => void
}

/** Asks the driver to confirm before the trip is cancelled for everyone on it. Show it only while it is open. */
export function CancelTrip({ trip, onCancelled, onRefused, onClose }: CancelTripProps) {
  const booked = trip.passengers.length
  return (
    <ConfirmWithMessage
      title={text.cancelTrip.title}
      trip={trip}
      messageLabel={booked ? text.cancelTrip.message : undefined}
      submitLabel={text.cancelTrip.submit}
      keepLabel={text.cancelTrip.keep}
      send={(message, signal) => supabase.rpc('cancel_trip', { trip_id: trip.id, message }).abortSignal(signal)}
      alreadyDone="trip_cancelled"
      onDone={onCancelled}
      onRefused={onRefused}
      onClose={onClose}
    >
      {booked > 0 &&
        (isSoon(trip.departs_at) ? (
          <CallAsWell people={trip.passengers}>{text.cancelTrip.callAsWell}</CallAsWell>
        ) : (
          <p>{text.cancelTrip.booked(booked)}</p>
        ))}
      <p className="help">{text.cancelTrip.help}</p>
    </ConfirmWithMessage>
  )
}
