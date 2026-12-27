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

export default defineConfig({
  testDir: 'tests/browser',
  forbidOnly: !!process.env.CI,
  timeout: 15_000,
  globalSetup: './tests/browser/email-text.ts',
  reporter: 'list',
  use: {
    ...devices['Pixel 7'],
    locale: 'da-DK',
    timezoneId: 'Europe/Copenhagen',
    // Set only where Chromium is already installed, see docs/agents/cloud-sessions.md.
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  projects: [
    { name: 'live', use: { baseURL: live }, testIgnore: 'test-version.spec.ts' },
    { name: 'test version', use: { baseURL: test }, testMatch: 'test-version.spec.ts' },
  ],
  webServer: [host('live', live), host('test', test)],
})
