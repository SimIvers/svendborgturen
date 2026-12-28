import { text } from './text'

// Asks Cloudflare Turnstile whether this looks like a person or a program. Most people see nothing.
// Supabase gets the answer together with the email, and decides. See docs/sign-in-settings.md.

/** The part of https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/ that the app uses. */
interface Turnstile {
  render(place: HTMLElement, options: Record<string, unknown>): string | undefined
  remove(id: string): void
}
declare const window: Window & { turnstile?: Turnstile }

const siteKey: string | undefined = import.meta.env.VITE_TURNSTILE_SITE_KEY
const script = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
/** How long to wait when the person has nothing to do. */
const patience = 15_000

/**
 * What to send along when asking for a code or signing in with a password. Each answer works only once.
 * Without an answer, for example because a blocker stops Cloudflare, it is empty. Supabase then refuses if the check
 * is on there, and lets people in if it is off. That way, the check can be turned off without a new release.
 */
export async function humanCheck(): Promise<{ captchaToken?: string }> {
  if (!siteKey) return {}
  try {
    return { captchaToken: await askCloudflare(siteKey) }
  } catch {
    return {}
  }
}

function load() {
  return new Promise<void>((resolve, reject) => {
    if (window.turnstile) return resolve()
    const element = document.createElement('script')
    element.src = script
    element.onload = () => resolve()
    element.onerror = () => {
      // Removed, so that the next try fetches it again.
      element.remove()
      reject(new Error('Cloudflare could not be reached'))
    }
    document.head.append(element)
  })
}

async function askCloudflare(sitekey: string) {
  const panel = makePanel()
  let id: string | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await new Promise<string>((resolve, reject) => {
      const giveUp = () => reject(new Error('No answer from Cloudflare'))
      timer = setTimeout(giveUp, patience)
      panel.onCancel(giveUp)
      load().then(() => {
        id = window.turnstile!.render(panel.place, {
          sitekey,
          language: 'da',
          theme: 'light',
          size: 'flexible',
          appearance: 'interaction-only',
          retry: 'never',
          callback: resolve,
          'before-interactive-callback': () => {
            clearTimeout(timer)
            panel.show()
          },
          'error-callback': () => {
            giveUp()
            // Says that the mistake is dealt with, so that it isn't written in the console.
            return true
          },
          'unsupported-callback': giveUp,
        })
      }).catch(reject)
    })
  } finally {
    clearTimeout(timer)
    if (id) window.turnstile?.remove(id)
    panel.remove()
  }
}

/** Where Cloudflare puts its box. It is invisible until the person has something to do in it. */
function makePanel() {
  const before = document.activeElement
  const panel = document.createElement('section')
  panel.className = 'human-check'
  const heading = document.createElement('h2')
  heading.id = 'human-check'
  heading.tabIndex = -1
  heading.textContent = text.humanCheck.title
  const place = document.createElement('div')
  const cancel = document.createElement('button')
  cancel.type = 'button'
  cancel.className = 'button secondary'
  cancel.textContent = text.humanCheck.cancel
  heading.hidden = cancel.hidden = true
  panel.append(heading, place, cancel)
  document.body.append(panel)
  let isShown = false
  return {
    place,
    show() {
      isShown = true
      heading.hidden = cancel.hidden = false
      panel.classList.add('shown')
      panel.setAttribute('role', 'dialog')
      panel.setAttribute('aria-labelledby', heading.id)
      heading.focus()
    },
    onCancel(cancelled: () => void) {
      cancel.addEventListener('click', cancelled)
    },
    remove() {
      panel.remove()
      if (isShown && before instanceof HTMLElement) before.focus()
    },
  }
}
