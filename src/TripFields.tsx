import { useId, useState } from 'react'
import { Calendar } from './Calendar'
import { pickedAddress } from './details'
import { useField, type Problems } from './Form'
import { CalendarIcon, MinusIcon, PlusIcon } from './icons'
import { problemFrom } from './problems'
import { text, type Problem } from './text'
import { dayOf, dayTitle, estimatedArrival, timeOf } from './time'

const mostSeats = 8

/** The database checks this too. Here we can show everything that is missing at once. */
export function whatIsMissing({ day, hour, street }: Record<string, string>): Problems {
  const problems: Problems = {}
  if (!day) problems.day = 'day_missing'
  if (!hour) problems.time = 'time_missing'
  if (!street) problems.address = 'address_missing'
  return problems
}

/** What the fields below and the address field hold, as the database wants it. */
export const tripDetails = (values: Record<string, string>) => ({
  day: values.day,
  departure: `${values.hour}:${values.minute}`,
  ...pickedAddress(values),
  seats: Number(values.seats),
})

const fieldOf: Partial<Record<Problem, string>> = {
  day_missing: 'day',
  day_locked: 'day',
  trip_too_far_ahead: 'day',
  time_missing: 'time',
  time_skipped: 'time',
  trip_in_past: 'time',
  trip_overlaps: 'time',
  address_missing: 'address',
}

/** Puts the database's refusal next to the field it is about. */
export function refusedTrip(error: { message: string; status?: number }): Problems {
  const reason = problemFrom(error)
  // The usual text for this one says that the address can be left out.
  const refused = reason === 'address_invalid' ? 'address_missing' : reason
  return { [fieldOf[refused] ?? 'form']: refused }
}

const twoDigits = (from: number, to: number, step: number) =>
  Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, index) => String(from + index * step).padStart(2, '0'))
const hours = twoDigits(0, 23, 1)
const minutes = twoDigits(0, 55, 5)

interface DepartureProps {
  toNyborg: boolean
  /** The departure of a trip that is being changed. */
  departsAt?: string
  /** Shows the day without a way to change it. */
  isDayLocked?: boolean
}

/** The day and time, and the arrival that follows from them. The form gets `day`, `hour` and `minute`. */
export function Departure({ toNyborg, departsAt, isDayLocked }: DepartureProps) {
  const [day, setDay] = useState(departsAt ? dayOf(departsAt) : '')
  const [hour, setHour] = useState(departsAt ? timeOf(departsAt).slice(0, 2) : '')
  const [minute, setMinute] = useState(departsAt ? timeOf(departsAt).slice(-2) : '00')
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
        {isDayLocked ? (
          <>
            <p className="locked-value">{dayTitle(day)}</p>
            <p className="help">{text.changeTrip.dayLocked}</p>
          </>
        ) : (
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
        )}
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

interface SeatsFieldProps {
  label: string
  help: string
  defaultValue: number
  /** The number of seats that are booked already. */
  booked?: number
}

export function SeatsField({ label, help, defaultValue, booked = 0 }: SeatsFieldProps) {
  const [seats, setSeats] = useState(defaultValue)
  const fewest = Math.max(1, booked)
  const id = useId()
  // The buttons stay in place at the limits, so that the keyboard's focus isn't lost.
  const change = (count: number) => setSeats(Math.min(mostSeats, Math.max(fewest, count)))
  return (
    <div role="group" aria-labelledby={id} className="seats-field">
      <div>
        <span id={id} className="label">
          {label}
        </span>
        <p className="help">{help}</p>
      </div>
      <div className="stepper">
        <button
          type="button"
          className="icon-button outlined"
          aria-label={text.offerTrip.fewer}
          aria-disabled={seats <= fewest}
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
