import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { addressText, type Address } from './addresses'
import { ProblemText } from './Form'
import { isUnanswered, longestWait, problemFrom } from './problems'
import { Sheet } from './Sheet'
import { text, type Problem } from './text'
import { dayOf, dayTitle } from './time'
import { Stops } from './TripParts'
import type { Trip } from './trips'

/** The database has the same limit, in checked_message(). */
const longestMessage = 200

interface Answer {
  error: { code?: string; message: string } | null
  status: number
}

interface ConfirmWithMessageProps {
  title: string
  trip: Trip & Address
  /** Leave it out when there is nobody to write to. */
  messageLabel?: string
  submitLabel: string
  /** The button that closes the question and changes nothing. */
  keepLabel: string
  /** Asks the database to make the change. It must stop when the signal says so. */
  send: (message: string, signal: AbortSignal) => PromiseLike<Answer>
  /** The database's reason for refusing when the change was already made. */
  alreadyDone: Problem
  onDone: () => void
  /** Called when the trip turned out to be different from what the list shows. */
  onRefused: () => void
  onClose: () => void
  /** What the member should know first. */
  children: ReactNode
}

/**
 * Asks the member to confirm something that can't be undone, with an optional message to the others on the trip.
 * Show it only while it is open.
 */
export function ConfirmWithMessage(props: ConfirmWithMessageProps) {
  const { title, trip, messageLabel, submitLabel, keepLabel, send, alreadyDone, children } = props
  const { onDone, onRefused, onClose } = props
  const id = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  const [message, setMessage] = useState('')
  const [problem, setProblem] = useState<Problem>()
  const [busy, setBusy] = useState(false)

  // Otherwise the message gets the focus, and the phone's keyboard may cover the question.
  useEffect(() => heading.current?.focus(), [])

  async function confirm() {
    if (busy) return
    setBusy(true)
    const { error, status } = await send(message, AbortSignal.timeout(longestWait))
    setBusy(false)
    // If the answer to the first try got lost, this is how we learn that it worked.
    const firstTryWorked = error?.message === alreadyDone && isUnanswered(problem)
    if (!error || firstTryWorked) return onDone()
    setProblem(problemFrom({ ...error, status }))
    onRefused()
  }

  return (
    <Sheet label={title} onClose={onClose} locked={busy}>
      {(close) => (
        <>
          <h2 ref={heading} tabIndex={-1}>
            {title}
          </h2>
          <h3>{dayTitle(dayOf(trip.departs_at))}</h3>
          <Stops trip={trip} place={addressText(trip)} />
          {!problem || isUnanswered(problem) ? (
            <>
              {children}
              {messageLabel && (
                <div className="field">
                  <label htmlFor={id}>{messageLabel}</label>
                  <textarea
                    id={id}
                    rows={2}
                    maxLength={longestMessage}
                    aria-describedby={`${id}-help`}
                    value={message}
                    onChange={(event) => setMessage(event.target.value)}
                  />
                  <p id={`${id}-help`} className="help">
                    {text.messageHelp}
                  </p>
                </div>
              )}
              <div className="actions">
                {problem && <ProblemText problem={problem} />}
                <button type="button" className="button danger" aria-disabled={busy} onClick={confirm}>
                  {submitLabel}
                </button>
                <button type="button" className="button secondary" disabled={busy} onClick={close}>
                  {keepLabel}
                </button>
              </div>
            </>
          ) : (
            <div className="actions">
              <ProblemText problem={problem} />
              <button type="button" className="button secondary" onClick={close}>
                {text.close}
              </button>
            </div>
          )}
        </>
      )}
    </Sheet>
  )
}
