import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { AddressField } from './AddressField'
import { Form, FormLoading } from './Form'
import { supabase } from './supabase'
import { text } from './text'
import { Departure, refusedTrip, SeatsField, tripDetails, whatIsMissing } from './TripFields'
import { DirectionChoice } from './TripParts'
import type { Direction } from './trips'
import { useProfile } from './useProfile'

/** For a driver's first trip. */
const usualSeats = 3

export function OfferTrip() {
  const { profile, problem, load } = useProfile()
  const navigate = useNavigate()
  const { from = '/mine-ture' } = (useLocation().state ?? {}) as { from?: string }
  const [direction, setDirection] = useState<Direction>('to_nyborg')
  const toNyborg = direction === 'to_nyborg'
  const { title } = text.offerTrip

  if (!profile) return <FormLoading title={title} back={from} problem={problem} onRetry={load} />
  return (
    <Form
      title={title}
      back={from}
      submitLabel={text.offerTrip.submit}
      extra={<p className="help">{text.offerTrip.returnTrip}</p>}
      onSubmit={async (values) => {
        const missing = whatIsMissing(values)
        if (Object.keys(missing).length) return missing
        const { error, status } = await supabase.rpc('post_trip', {
          direction: values.direction,
          ...tripDetails(values),
        })
        if (error) return refusedTrip({ ...error, status })
        navigate('/mine-ture', { state: { saved: text.offerTrip.saved } })
      }}
    >
      <DirectionChoice value={direction} onChange={setDirection} />
      <Departure toNyborg={toNyborg} />
      <AddressField
        label={toNyborg ? text.offerTrip.from : text.offerTrip.to}
        help={text.offerTrip.addressHelp}
        unavailable={text.offerTrip.addressUnavailable}
        defaultValue={profile.address}
      />
      <SeatsField
        label={text.offerTrip.seats}
        help={text.offerTrip.seatsHelp}
        defaultValue={profile.lastSeats ?? usualSeats}
      />
    </Form>
  )
}
