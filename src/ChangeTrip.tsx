import { useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router'
import { AddressField } from './AddressField'
import { Form, FormLoading } from './Form'
import { supabase } from './supabase'
import { text } from './text'
import { Departure, refusedTrip, SeatsField, tripDetails, whatIsMissing } from './TripFields'
import { dayOf, timeOf } from './time'
import { useTrips, type TripIDrive } from './trips'

const back = '/mine-ture'

export function ChangeTrip() {
  const { id } = useParams()
  const { trips, problem, load } = useTrips('trips_i_drive')
  if (!trips) return <FormLoading title={text.changeTrip.title} back={back} problem={problem} onRetry={load} />
  const trip = trips.find((trip) => trip.id === id)
  return trip ? <ChangeForm trip={trip} /> : <Navigate to={back} replace />
}

/** Whether passengers need to hear about it. They don't for a new number of seats. */
const isMoved = (trip: TripIDrive, now: ReturnType<typeof tripDetails>) =>
  now.day !== dayOf(trip.departs_at) ||
  now.departure !== timeOf(trip.departs_at).replace('.', ':') ||
  now.street !== trip.street ||
  now.house_number !== trip.house_number ||
  now.town !== trip.town

function ChangeForm({ trip: newest }: { trip: TripIDrive }) {
  const navigate = useNavigate()
  // The trip as it was when the form opened. Nothing changes under the driver's fingers when it is fetched again.
  const [trip] = useState(newest)
  const toNyborg = trip.direction === 'to_nyborg'
  const booked = trip.passengers.length

  return (
    <Form
      title={text.changeTrip.title}
      intro={text.changeTrip.direction[trip.direction]}
      back={back}
      submitLabel={text.changeTrip.submit}
      onSubmit={async (values) => {
        const missing = whatIsMissing(values)
        if (Object.keys(missing).length) return missing
        const details = tripDetails(values)
        // The answer is the number of passengers. Someone may have booked since the form opened.
        const { data: passengers, error, status } = await supabase.rpc('change_trip', { trip_id: trip.id, ...details })
        if (error) return refusedTrip({ ...error, status })
        const mustTell = passengers > 0 && isMoved(trip, details)
        navigate(back, {
          state: mustTell
            ? { saved: text.changeTrip.savedTellPassengers, tellAbout: trip.id }
            : { saved: text.changeTrip.saved },
        })
      }}
    >
      <Departure toNyborg={toNyborg} departsAt={trip.departs_at} isDayLocked={booked > 0} />
      <AddressField
        label={toNyborg ? text.offerTrip.from : text.offerTrip.to}
        help={text.offerTrip.addressHelp}
        unavailable={text.offerTrip.addressUnavailable}
        defaultValue={{ street: trip.street, house_number: trip.house_number, town: trip.town }}
      />
      <SeatsField
        label={text.changeTrip.seats}
        help={text.changeTrip.seatsHelp(booked)}
        defaultValue={trip.seats}
        booked={booked}
      />
    </Form>
  )
}
