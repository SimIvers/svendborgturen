import { useEffect, useRef, useState } from 'react'
import { BackIcon, ForwardIcon } from './icons'
import { text } from './text'
import { addMonths, dayName, daysIn, monthName, today } from './time'

interface CalendarProps {
  chosen?: string
  /** Days with trips. They get a dot. */
  marked?: Set<string>
  onPick: (day: string) => void
  onClose: () => void
}

/** Slides up from the bottom, to pick a day from today and a year ahead. Show it only while it is open. */
export function Calendar({ chosen, marked, onPick, onClose }: CalendarProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const first = today()
  const firstMonth = first.slice(0, 7)
  const last = `${Number(first.slice(0, 4)) + 1}${first.slice(4)}`
  const [month, setMonth] = useState((chosen ?? first).slice(0, 7))
  const { days, before } = daysIn(month)

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  // Closing the dialog itself, before it is removed, moves the focus back to the button that opened it.
  const close = () => dialog.current?.close()

  return (
    <dialog
      ref={dialog}
      className="sheet"
      aria-label={text.calendar.title}
      onClose={onClose}
      // A tap on the dialog itself, and not on its content, is on the dark area around it.
      onClick={(event) => event.target === event.currentTarget && close()}
    >
      <div className="calendar">
        <div className="title-row">
          <h2 aria-live="polite">{monthName(month)}</h2>
          <div className="months">
            <button
              type="button"
              className="icon-button outlined"
              aria-label={text.calendar.previous}
              disabled={month <= firstMonth}
              onClick={() => setMonth(addMonths(month, -1))}
            >
              <BackIcon />
            </button>
            <button
              type="button"
              className="icon-button outlined"
              aria-label={text.calendar.next}
              disabled={month >= last.slice(0, 7)}
              onClick={() => setMonth(addMonths(month, 1))}
            >
              <ForwardIcon />
            </button>
          </div>
        </div>
        <div className="days">
          {text.calendar.weekdays.map((name) => (
            <span key={name} aria-hidden="true" className="weekday">
              {name}
            </span>
          ))}
          {days.map((day, index) => {
            const hasTrips = marked?.has(day)
            return (
              <button
                key={day}
                type="button"
                className={hasTrips ? 'has-trips' : undefined}
                style={index === 0 ? { gridColumnStart: before + 1 } : undefined}
                aria-label={hasTrips ? text.calendar.hasTrips(dayName(day)) : dayName(day)}
                aria-current={day === first ? 'date' : undefined}
                aria-pressed={day === chosen}
                disabled={day < first || day > last}
                onClick={() => {
                  onPick(day)
                  close()
                }}
              >
                {index + 1}
              </button>
            )
          })}
        </div>
        <button type="button" className="button secondary" onClick={close}>
          {text.close}
        </button>
      </div>
    </dialog>
  )
}
