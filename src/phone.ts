/** What this phone can do, and its connection to the service that brings it notifications. */
import { supabase } from './supabase'

export type Brand = 'iphone' | 'android'

/** iPads are here too. Newer ones say that they are a Mac, but a Mac has no touch screen. */
const isApple =
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

/** Anything that isn't an iPhone is shown the guide for Android first. */
export const brand: Brand = isApple ? 'iphone' : 'android'

/**
 * A computer has a mouse or a touchpad. Some phones and tablets say that they have one too, so they are ruled out by
 * name, and a phone that asks for the computer version of a page is ruled out by its touch screen.
 */
export const isComputer =
  !isApple && !/Android/.test(navigator.userAgent) && matchMedia('(hover: hover) and (pointer: fine)').matches

/** Whether the app was opened from the home screen, and not in a browser. */
export const isInstalled = () =>
  matchMedia('(display-mode: standalone)').matches || ('standalone' in navigator && navigator.standalone === true)

export type PhoneState =
  /** Notifications arrive on this phone. */
  | 'on'
  /** They are turned on, but the phone's own service has refused the latest ones. */
  | 'failing'
  /** They can be turned on here. */
  | 'off'
  /** The member said no when the phone asked, or later in the phone's settings. Only they can undo it there. */
  | 'blocked'
  /** On an iPhone, only apps on the home screen can have notifications. */
  | 'needs_installing'
  | 'unsupported'
  /** The keys for sending have not been made yet, see scripts/release.sh. */
  | 'not_ready'

/** What can be known without asking the member. 'on' may still need connectPhone. */
export function phoneState(publicKey: string | null): PhoneState {
  if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) {
    return isApple && !isInstalled() ? 'needs_installing' : 'unsupported'
  }
  if (!publicKey) return 'not_ready'
  if (Notification.permission === 'denied') return 'blocked'
  return Notification.permission === 'granted' ? 'on' : 'off'
}

/**
 * Starts the program that works in the background (public/service-worker.js), for everyone who opens the app.
 * Without it the app still works, but it says nothing in Danish when it is opened without internet.
 */
export const startBackgroundProgram = () => navigator.serviceWorker?.register('/service-worker.js').catch(() => {})

/**
 * Connects this phone to the signed-in member, once they have allowed notifications. It is called every time the app
 * opens, because a connection can end without anyone noticing. Returns the database's error, if there is one.
 */
export async function connectPhone(publicKey: string) {
  await navigator.serviceWorker.register('/service-worker.js')
  const { pushManager } = await navigator.serviceWorker.ready
  let connection = await pushManager.getSubscription()
  if (connection && keyOf(connection) !== publicKey) {
    await connection.unsubscribe()
    connection = null
  }
  connection ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey })
  const { endpoint, keys } = connection.toJSON()
  const { error, status } = await supabase.rpc('connect_phone', { endpoint, p256dh: keys?.p256dh, auth: keys?.auth })
  return error && { ...error, status }
}

/** The key it was made with, written like the one from the database. */
function keyOf({ options }: PushSubscription) {
  const bytes = new Uint8Array(options.applicationServerKey ?? [])
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/**
 * Stops notifications on a phone where nobody is signed in. The database stops sending to it by itself when the
 * sign-in ends, but it may not have heard about it if the phone was offline.
 */
export async function disconnectPhone() {
  const registration = await navigator.serviceWorker?.getRegistration()
  const connection = await registration?.pushManager?.getSubscription()
  await connection?.unsubscribe()
}
