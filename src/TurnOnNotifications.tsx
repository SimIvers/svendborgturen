import { useEffect, useRef } from 'react'
import { Link, useLocation } from 'react-router'
import { BackButton } from './Form'
import { InstallGuide, NotificationSettings } from './NotificationParts'
import { text } from './text'
import { useNotifications } from './useNotifications'

/** The last step of signing up. Members can also open it later, from the three tabs. */
export function TurnOnNotifications() {
  const { isSigningUp, from = '/min-profil' } = (useLocation().state ?? {}) as { isSigningUp?: boolean; from?: string }
  const notifications = useNotifications()
  const heading = useRef<HTMLHeadingElement>(null)
  // Tells people who use a screen reader that this is a new screen.
  useEffect(() => heading.current?.focus(), [])

  const isLoading = notifications.wantsAlerts === undefined && !notifications.problem
  const isDone = notifications.phone === 'on' || notifications.phone === 'failing'
  return (
    <main className="screen form-screen" aria-busy={isLoading}>
      <title>{`${text.notifications.title} · ${text.appName}`}</title>
      <div className="form-top">
        {isSigningUp ? <p className="step">{text.signUp.step(5)}</p> : <BackButton to={from} />}
      </div>
      <div className="intro">
        <h1 ref={heading} tabIndex={-1}>
          {text.notifications.title}
        </h1>
        <p>{text.notifications.intro}</p>
      </div>
      <NotificationSettings notifications={notifications} />
      <InstallGuide />
      {isSigningUp && (
        <Link to="/find-ture" replace className={isDone ? 'button' : 'button secondary'}>
          {isDone ? text.continue : text.notifications.later}
        </Link>
      )}
    </main>
  )
}
