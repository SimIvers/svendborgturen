import { defineConfig, devices } from '@playwright/test'
import { localConnection } from './supabase/local/connection'

const live = 'http://127.0.0.1:4173'
const test = 'http://127.0.0.1:4174'

// Each test worker reads this file again. They get the answer from the first time.
process.env.TEST_DATABASE ??= JSON.stringify(localConnection())
const { url, publicKey } = JSON.parse(process.env.TEST_DATABASE)

// The finished build in Cloudflare's own server, so the tests see the same files and settings that members get.
const host = (version: string, address: string) => ({
  command: `npm run build:${version} && npx wrangler dev --env ${version} --ip 127.0.0.1 --port ${new URL(address).port} --inspector-port 0 --persist-to .wrangler/${version}`,
  url: address,
  env: { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLIC_KEY: publicKey, VITE_ADDRESS_SEARCH_CODE: 'made-up-code', VITE_SENTRY_DSN: 'https://made-up-key@reports.example.com/42' },
  reuseExistingServer: false,
})

const android = {
  ...devices['Pixel 7'],
  // The whole browser without its window. The smaller one that Playwright normally uses can't show notifications.
  channel: 'chromium',
  // Set only where Chromium is already installed, see docs/agents/cloud-sessions.md.
  launchOptions: { executablePath: process.env.CHROMIUM_PATH },
}
// WebKit is the engine inside Safari. Every browser on an iPhone uses it.
const iphone = {
  ...devices['iPhone 15'],
  // With a background program, Playwright can't change or answer this engine's requests any more, and most tests do that.
  // So the background program is only tested in Chromium.
  serviceWorkers: 'block',
} as const

/** These have a project of their own below. */
const special = ['whole-story.spec.ts', 'test-version.spec.ts']

export default defineConfig({
  testDir: 'tests/browser',
  forbidOnly: !!process.env.CI,
  timeout: 15_000,
  globalSetup: './tests/browser/setup.ts',
  reporter: 'list',
  use: {
    locale: 'da-DK',
    timezoneId: 'Europe/Copenhagen',
    // When a test fails at GitHub, the run has these to download. See docs/testing.md.
    screenshot: 'only-on-failure',
    trace: process.env.CI ? 'retain-on-failure' : 'off',
  },
  projects: [
    { name: 'android', use: { ...android, baseURL: live }, testIgnore: special },
    { name: 'iphone', use: { ...iphone, baseURL: live }, testIgnore: special },
    // Opens an Android phone by itself too.
    { name: 'whole story', use: { ...iphone, baseURL: live }, testMatch: 'whole-story.spec.ts' },
    { name: 'test version', use: { ...android, baseURL: test }, testMatch: 'test-version.spec.ts' },
  ],
  webServer: [host('live', live), host('test', test)],
})
