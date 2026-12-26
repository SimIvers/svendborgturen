import { defineConfig, devices } from '@playwright/test'

const live = 'http://127.0.0.1:4173'
const test = 'http://127.0.0.1:4174'

// The finished build in Cloudflare's own server, so the tests see the same files and settings that members get.
const host = (version: string, address: string) => ({
  command: `npm run build:${version} && npx wrangler dev --env ${version} --ip 127.0.0.1 --port ${new URL(address).port} --inspector-port 0 --persist-to .wrangler/${version}`,
  url: address,
  reuseExistingServer: false,
})

export default defineConfig({
  testDir: 'tests/browser',
  forbidOnly: !!process.env.CI,
  timeout: 15_000,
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
