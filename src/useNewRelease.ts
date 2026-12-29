import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'

/** The commit this app was made from. It is not known while the app is being developed. */
const thisRelease: string | undefined = import.meta.env.VITE_RELEASE

/**
 * Put this on everything that would be lost if the app was opened again: what someone is writing or deciding, and what
 * is only shown once. A new release waits until none of it is on the screen.
 */
export const keepOpen = { 'data-keep-open': true }

const isSafe = () => !document.querySelector('[data-keep-open]')

/** Whether the server has another release than this one. It can also be an older one, after "Go back". */
async function isReplaced() {
  try {
    // The build makes this file, see vite.config.ts. A slow answer could interrupt someone who has begun to read.
    const answer = await fetch('/release.txt', { cache: 'no-store', signal: AbortSignal.timeout(5000) })
    return answer.ok && (await answer.text()).trim() !== thisRelease
  } catch {
    // No connection. The app asks again the next time.
    return false
  }
}

/**
 * Phones can keep an app open for days, and it would stay on the release it was opened with. So it asks for a new one
 * whenever someone comes back to it, and then opens itself again, on the same screen. Returns true while it does that.
 * It never asks right after opening, so it can't go in circles while Cloudflare is still replacing the old release.
 */
export function useNewRelease() {
  const [isOpeningAgain, setIsOpeningAgain] = useState(false)
  const isWaiting = useRef(false)
  const { pathname } = useLocation()

  useEffect(() => {
    if (!thisRelease) return
    const ask = async () => {
      if (document.hidden) return
      isWaiting.current ||= await isReplaced()
      if (isWaiting.current && isSafe()) setIsOpeningAgain(true)
    }
    document.addEventListener('visibilitychange', ask)
    return () => document.removeEventListener('visibilitychange', ask)
  }, [])

  // If they were in the middle of something, it waits for the next screen. That screen must be drawn first, because
  // it may have something to keep too.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (isWaiting.current && isSafe()) setIsOpeningAgain(true)
    })
    return () => clearTimeout(timer)
  }, [pathname])

  // The screens are gone by now, so nothing can be pressed or marked as seen in the last moment.
  useEffect(() => {
    if (isOpeningAgain) window.location.reload()
  }, [isOpeningAgain])

  return isOpeningAgain
}
