import { createHash } from 'node:crypto'
import type { Plugin } from 'vite'
import { offlineStyle } from '../src/offlinePage.ts'

/**
 * Tells the browser what the app may do, so that a mistake in the code or in a component does less harm.
 * Cloudflare reads the file _headers next to the app: https://developers.cloudflare.com/workers/static-assets/headers/
 * If the app needs to contact a new address, add it here. Otherwise the browser refuses, and says so in its console.
 */
export function securityHeaders(env: Record<string, string>): Plugin {
  return {
    name: 'security-headers',
    apply: 'build',
    generateBundle() {
      const mayContact = [
        "'self'",
        new URL(env.VITE_SUPABASE_URL!).origin,
        // The address search, and the list of leaked passwords.
        'https://adressevaelger.dk',
        'https://api.pwnedpasswords.com',
        ...(env.VITE_SENTRY_DSN ? [new URL(env.VITE_SENTRY_DSN).origin] : []),
      ]
      // Turnstile, which checks that someone is a person: a script, and a box that is a page of its own.
      const humanCheck = env.VITE_TURNSTILE_SITE_KEY ? ['https://challenges.cloudflare.com'] : []
      const rules = {
        'default-src': "'none'",
        // Only the app's own files, and that check. Never add 'unsafe-inline' to script-src: it would let in code from others.
        'script-src': ["'self'", ...humanCheck].join(' '),
        'frame-src': humanCheck[0] ?? "'none'",
        // And the style inside the page for phones without internet, known by its fingerprint.
        'style-src': `'self' 'sha256-${createHash('sha256').update(offlineStyle).digest('base64')}'`,
        // Small pictures, such as the logo, are put inside the code as data.
        'img-src': "'self' data:",
        'font-src': "'self'",
        'manifest-src': "'self'",
        'worker-src': "'self'",
        'connect-src': mayContact.join(' '),
        'base-uri': "'none'",
        'form-action': "'self'",
        // No other website can show the app inside its own page and trick someone into pressing a button.
        'frame-ancestors': "'none'",
      }
      const headers = {
        'Content-Security-Policy': Object.entries(rules)
          .map((rule) => rule.join(' '))
          .join('; '),
        // Always use the locked connection (https).
        'Strict-Transport-Security': 'max-age=31536000',
        'X-Content-Type-Options': 'nosniff',
        // Other websites don't learn which screen someone came from.
        'Referrer-Policy': 'no-referrer',
        'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
      }
      const lines = Object.entries(headers).map(([name, value]) => `  ${name}: ${value}`)
      this.emitFile({ type: 'asset', fileName: '_headers', source: ['/*', ...lines, ''].join('\n') })
    },
  }
}
