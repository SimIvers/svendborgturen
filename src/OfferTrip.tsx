import { useId, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { AddressField } from './AddressField'
import { Calendar } from './Calendar'
import { pickedAddress } from './details'
import { Form, FormLoading, useField, type Problems } from './Form'
import { CalendarIcon, MinusIcon, PlusIcon } from './icons'
import { problemFrom } from './problems'
import { supabase } from './supabase'
import { text, type Problem } from './text'
import { dayTitle, estimatedArrival } from './time'
import { DirectionChoice } from './TripParts'
import type { Direction } from './trips'
import { useProfile } from './useProfile'

/** For a driver's first trip. */
const usualSeats = 3
const mostSeats = 8

/** The database checks this too. Here we can show everything that is missing at once. */
function whatIsMissing({ day, hour, street }: Record<string, string>): Problems {
  const problems: Problems = {}
  if (!day) problems.day = 'day_missing'
  if (!hour) problems.time = 'time_missing'
  if (!street) problems.address = 'address_missing'
  return problems
}

const fieldOf: Partial<Record<Problem, string>> = {
  day_missing: 'day',
  trip_too_far_ahead: 'day',
  time_missing: 'time',
  time_skipped: 'time',
  trip_in_past: 'time',
  trip_overlaps: 'time',
  address_missing: 'address',
}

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
        const { direction, day, hour, minute, seats } = values
        const { error, status } = await supabase.rpc('post_trip', {
          direction,
          day,
          departure: `${hour}:${minute}`,
          ...pickedAddress(values),
          seats: Number(seats),
        })
        if (error) {
          const reason = problemFrom({ ...error, status })
          // The usual text for this one says that the address can be left out.
          const refused = reason === 'address_invalid' ? 'address_missing' : reason
          return { [fieldOf[refused] ?? 'form']: refused }
        }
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
      <SeatsField defaultValue={profile.lastSeats ?? usualSeats} />
    </Form>
  )
}

const twoDigits = (from: number, to: number, step: number) =>
  Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, index) => String(from + index * step).padStart(2, '0'))
const hours = twoDigits(0, 23, 1)
const minutes = twoDigits(0, 55, 5)

/** The day and time, and the arrival that follows from them. The form gets `day`, `hour` and `minute`. */
function Departure({ toNyborg }: { toNyborg: boolean }) {
  const [day, setDay] = useState('')
  const [hour, setHour] = useState('')
  const [minute, setMinute] = useState('00')
  const [isChoosing, setIsChoosing] = useState(false)
  const dayField = useField('day')
  const timeField = useField('time')
  const id = useId()
  function pickDay(day: string) {
    // The time may have been wrong only for the day that was chosen before.
    dayField.solved()
    if (hour) timeField.solved()
    setDay(day)
  }
  function changeTime(hour: string, minute: string) {
    timeField.solved()
    setHour(hour)
    setMinute(minute)
  }
  const arrival = day && hour ? estimatedArrival(day, `${hour}:${minute}`) : undefined
  return (
    <>
      <div className="field">
        <span id={`${id}-day`} className="label">
          {text.offerTrip.day}
        </span>
        <button
          type="button"
          id={dayField.input.id}
          className="choice"
          data-invalid={dayField.input['aria-invalid']}
          aria-describedby={dayField.input['aria-describedby']}
          aria-labelledby={`${id}-day ${id}-chosen`}
          aria-haspopup="dialog"
          onClick={() => setIsChoosing(true)}
        >
          <span id={`${id}-chosen`} className={day ? undefined : 'empty'}>
            {day ? dayTitle(day) : text.calendar.title}
          </span>
          <CalendarIcon />
        </button>
        <input type="hidden" name="day" value={day} />
        {dayField.messages}
        {isChoosing && <Calendar chosen={day || undefined} onPick={pickDay} onClose={() => setIsChoosing(false)} />}
      </div>
      <fieldset className="field">
        <legend>{text.offerTrip.time}</legend>
        <div className="clock">
          <select
            {...timeField.input}
            name="hour"
            aria-label={text.offerTrip.hour}
            value={hour}
            onChange={(event) => changeTime(event.target.value, minute)}
          >
            <option value="">–</option>
            {hours.map((hour) => (
              <option key={hour}>{hour}</option>
            ))}
          </select>
          <span aria-hidden="true">.</span>
          <select
            name="minute"
            aria-label={text.offerTrip.minute}
            value={minute}
            onChange={(event) => changeTime(hour, event.target.value)}
          >
            {minutes.map((minute) => (
              <option key={minute}>{minute}</option>
            ))}
          </select>
        </div>
        {timeField.messages}
        <p role="status" className="arrival">
          {arrival && text.offerTrip.arrival(arrival, toNyborg)}
        </p>
      </fieldset>
    </>
  )
}

function SeatsField({ defaultValue }: { defaultValue: number }) {
  const [seats, setSeats] = useState(defaultValue)
  const id = useId()
  // The buttons stay in place at the limits, so that the keyboard's focus isn't lost.
  const change = (count: number) => setSeats(Math.min(mostSeats, Math.max(1, count)))
  return (
    <div role="group" aria-labelledby={id} className="seats-field">
      <div>
        <span id={id} className="label">
          {text.offerTrip.seats}
        </span>
        <p className="help">{text.offerTrip.seatsHelp}</p>
      </div>
      <div className="stepper">
        <button
          type="button"
          className="icon-button outlined"
          aria-label={text.offerTrip.fewer}
          aria-disabled={seats === 1}
          onClick={() => change(seats - 1)}
        >
          <MinusIcon />
        </button>
        <output>{seats}</output>
        <button
          type="button"
          className="icon-button outlined"
          aria-label={text.offerTrip.more}
          aria-disabled={seats === mostSeats}
          onClick={() => change(seats + 1)}
        >
          <PlusIcon />
        </button>
      </div>
      <input type="hidden" name="seats" value={seats} />
    </div>
  )
}
