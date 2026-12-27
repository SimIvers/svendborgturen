import { ConfirmWithMessage } from './ConfirmWithMessage'
import { supabase } from './supabase'
import { text } from './text'
import { isSoon } from './time'
import { CallAsWell, Driver } from './TripParts'
import { driverOf, type TripIJoined } from './trips'

interface LeaveTripProps {
  trip: TripIJoined
  onLeft: () => void
  onRefused: () => void
  onClose: () => void
}

/** Asks a passenger to confirm before they give up their seat. Show it only while it is open. */
export function LeaveTrip({ trip, onLeft, onRefused, onClose }: LeaveTripProps) {
  return (
    <ConfirmWithMessage
      title={text.leaveTrip.title}
      trip={trip}
      messageLabel={text.leaveTrip.message}
      submitLabel={text.leaveTrip.submit}
      keepLabel={text.leaveTrip.keep}
      send={(message, signal) => supabase.rpc('leave_trip', { trip_id: trip.id, message }).abortSignal(signal)}
      alreadyDone="not_booked"
      onDone={onLeft}
      onRefused={onRefused}
      onClose={onClose}
    >
      {isSoon(trip.departs_at) ? (
        <CallAsWell people={[driverOf(trip)]}>{text.leaveTrip.callAsWell}</CallAsWell>
      ) : (
        <Driver name={trip.driver_name} />
      )}
      <p className="help">{text.leaveTrip.help}</p>
    </ConfirmWithMessage>
  )
}
