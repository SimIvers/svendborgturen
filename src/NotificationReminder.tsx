import { useState } from 'react'
import { useLocation, useNavigate, useOutletContext } from 'react-router'
import { BellIcon, CloseIcon } from './icons'
import { isInstalled } from './phone'
import { text } from './text'
import type { Notifications } from './useNotifications'

/** Where this phone remembers that the member closed the reminder. */
const place = 'notification-reminder-closed'

/** For when nobody is signed in: whoever signs in next gets the reminder again. */
export const forgetClosedReminder = () => localStorage.removeItem(place)

/**
 * Permission to show notifications belongs to each phone, and on an iPhone also to the app on the home screen. So the
 * app starts without it there, even if the member had it in the browser or wants new-trip alerts. The reminder isn't
 * shown in a browser, where they may have chosen to do without.
 */
export function useNotificationReminder({ phone }: Notifications) {
  const [isClosed, setIsClosed] = useState(() => localStorage.getItem(place) !== null)
  const { pathname } = useLocation()
  return {
    // My profile has the whole explanation and the same button.
    isShown: !isClosed && (phone === 'off' || phone === 'blocked') && isInstalled() && pathname !== '/min-profil',
    close: () => {
      localStorage.setItem(place, 'yes')
      setIsClosed(true)
    },
  }
}

interface NotificationReminderProps {
  notifications: Notifications
  onClose: () => void
}

/** Stays above the tabs until notifications are on or the member closes it. */
export function NotificationReminder({ notifications: { phone, turnOn }, onClose }: NotificationReminderProps) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [busy, setBusy] = useState(false)
  return (
    <section className="reminder" aria-label={text.reminder.label}>
      <BellIcon />
      <p>{text.reminder.explanation}</p>
      <button
        type="button"
        className="reminder-action"
        aria-disabled={busy}
        onClick={async () => {
          if (busy) return
          setBusy(true)
          if (phone === 'off') await turnOn()
          // That screen says how it went, and what to do if the phone said no.
          navigate('/notifikationer', { state: { from: pathname } })
        }}
      >
        {phone === 'off' ? text.reminder.turnOn : text.reminder.showHow}
      </button>
      <button type="button" className="icon-button" aria-label={text.reminder.close} onClick={onClose}>
        <CloseIcon />
      </button>
    </section>
  )
}

export interface TabContext {
  notifications: Notifications
  isReminded: boolean
}

/** Only for the screens with tabs. They share it with the reminder, so that they always agree. */
export const useTabContext = () => useOutletContext<TabContext>()
