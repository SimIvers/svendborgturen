import { defineConfig, devices } from '@playwright/test'
import { localConnection } from './supabase/local/connection'

const address = 'http://127.0.0.1:4173'

// Each test worker reads this file again. They get the answer from the first time.
process.env.TEST_DATABASE ??= JSON.stringify(localConnection())
const { url, publicKey } = JSON.parse(process.env.TEST_DATABASE)

export default defineConfig({
  testDir: 'tests/browser',
  forbidOnly: !!process.env.CI,
  timeout: 15_000,
  globalSetup: './tests/browser/email-text.ts',
  reporter: 'list',
  use: {
    ...devices['Pixel 7'],
    baseURL: address,
    locale: 'da-DK',
    timezoneId: 'Europe/Copenhagen',
    // Set only where Chromium is already installed, see docs/agents/cloud-sessions.md.
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  // Test the finished build, the same files that members will get.
  webServer: {
    command: 'npm run build && npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
    url: address,
    env: { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLIC_KEY: publicKey },
    reuseExistingServer: false,
  },
})
