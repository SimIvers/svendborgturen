import { devices } from '@playwright/test'

// The phones that the browser tests pretend to be. Used for the app on this computer and for the real versions.

export const danish = { locale: 'da-DK', timezoneId: 'Europe/Copenhagen' }

export const android = {
  ...devices['Pixel 7'],
  // The whole browser without its window. The smaller one that Playwright normally uses can't show notifications.
  channel: 'chromium',
  // Set only where Chromium is already installed, see docs/agents/cloud-sessions.md.
  launchOptions: { executablePath: process.env.CHROMIUM_PATH },
}
// WebKit is the engine inside Safari. Every browser on an iPhone uses it.
export const iphone = {
  ...devices['iPhone 15'],
  // With a background program, Playwright can't change or answer this engine's requests any more, and most tests do that.
  // So the background program is only tested in Chromium.
  serviceWorkers: 'block',
} as const
