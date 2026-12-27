import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { LoadProblem, ProblemText } from './Form'
import { AddToScreenIcon, BellIcon, CheckIcon, MenuIcon, ShareIcon, TripsIcon } from './icons'
import { brand, isInstalled, type Brand } from './phone'
import { text } from './text'
import type { Notifications } from './useNotifications'

/** Whether notifications work on this phone, the way to turn them on, and the choice of new-trip alerts. */
export function NotificationSettings({ notifications }: { notifications: Notifications }) {
  const { phone, wantsAlerts, problem, load, turnOn, changeAlerts } = notifications
  const [busy, setBusy] = useState(false)
  if (wantsAlerts === undefined) return problem && <LoadProblem problem={problem} onRetry={load} />

  return (
    <>
      {phone && (
        <div aria-live="polite" className={phone === 'on' ? 'phone-state on' : 'phone-state'}>
          {phone === 'on' ? <CheckIcon /> : <BellIcon />}
          <div>
            <p className="phone-state-name">{text.notifications.states[phone].name}</p>
            <p>{text.notifications.states[phone].help}</p>
          </div>
        </div>
      )}
      {phone && phone !== 'on' && (
        <div>
          <p className="phone-state-name">{text.notifications.risk.name}</p>
          <p>{text.notifications.risk.explanation}</p>
        </div>
      )}
      {problem && <ProblemText problem={problem} />}
      {phone === 'off' && (
        <button
          type="button"
          className="button"
          aria-disabled={busy}
          onClick={async () => {
            if (busy) return
            setBusy(true)
            await turnOn()
            setBusy(false)
          }}
        >
          {text.notifications.turnOn}
        </button>
      )}
      <label className="switch-row">
        <span>
          {text.notifications.alerts}
          <span className="help">{text.notifications.alertsHelp}</span>
          {wantsAlerts && phone && phone !== 'on' && phone !== 'failing' && (
            <span className="not-yet">{text.notifications.alertsNotYet}</span>
          )}
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={wantsAlerts}
          onChange={(event) => changeAlerts(event.target.checked)}
        />
      </label>
    </>
  )
}

/** Tells members with trips what they risk without notifications on this phone. */
export function NotificationRisk({ notifications: { phone } }: { notifications: Notifications }) {
  if (!phone || phone === 'on') return
  return (
    <div className="phone-state">
      <BellIcon />
      <div>
        <p className="phone-state-name">{text.notifications.risk.name}</p>
        <p>{text.notifications.risk.explanation}</p>
        <Link to="/notifikationer" state={{ from: '/mine-ture' }} className="text-button">
          {phone === 'failing' ? text.notifications.seeMore : text.notifications.turnOn}
        </Link>
      </div>
    </div>
  )
}

const steps: Record<Brand, ReactNode[]> = {
  iphone: [<ShareIcon />, <AddToScreenIcon />, <TripsIcon />],
  android: [<MenuIcon />, <AddToScreenIcon />, <TripsIcon />],
}

/** How to put the app on the home screen. */
export function InstallGuide() {
  const [chosen, setChosen] = useState<Brand>(brand)
  const guide = text.installGuide[chosen]
  return (
    <section className="install-guide">
      <h2>{text.installGuide.title}</h2>
      <fieldset className="direction">
        <legend className="visually-hidden">{text.installGuide.choose}</legend>
        {(['iphone', 'android'] as const).map((each) => (
          <label key={each}>
            <input
              type="radio"
              name="phone"
              value={each}
              checked={each === chosen}
              onChange={() => setChosen(each)}
            />
            {text.installGuide[each].name}
          </label>
        ))}
      </fieldset>
      <ol className="steps">
        {guide.steps.map((step, index) => (
          <li key={step}>
            {steps[chosen][index]}
            <p>{step}</p>
          </li>
        ))}
      </ol>
      <p className="help">{guide.help}</p>
    </section>
  )
}

/** Shown when there are no trips to find. */
export function AlertsOffer({ notifications }: { notifications: Notifications }) {
  const { phone, wantsAlerts, problem, changeAlerts } = notifications
  const navigate = useNavigate()
  if (wantsAlerts === undefined || !phone) return
  if (wantsAlerts && phone === 'on') return <p aria-live="polite">{text.alertsOffer.on}</p>
  return (
    <>
      <p>{text.alertsOffer.offer}</p>
      {problem && <ProblemText problem={problem} />}
      <button
        type="button"
        className="button secondary small at-start"
        onClick={async () => {
          const isSaved = wantsAlerts || (await changeAlerts(true))
          if (isSaved && phone !== 'on') navigate('/notifikationer')
        }}
      >
        <BellIcon />
        {text.alertsOffer.submit}
      </button>
    </>
  )
}

/**
 * On an iPhone, the app starts from the beginning once it is on the home screen. This leads the member on to the last
 * step. It isn't shown in a browser, where they may have chosen to do without.
 */
export function LastStep({ notifications }: { notifications: Notifications }) {
  const navigate = useNavigate()
  if (notifications.phone !== 'off' || !isInstalled()) return
  return (
    <div className="note last-step">
      <p>{text.lastStep.explanation}</p>
      <button type="button" className="button small" onClick={() => navigate('/notifikationer')}>
        {text.lastStep.submit}
      </button>
    </div>
  )
}
