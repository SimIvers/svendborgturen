import { defineConfig } from '@playwright/test'
import shared from './playwright.config'

// For the real test and live versions, after each release and once a day. Only looks: it changes nothing there.
//   APP_ADDRESS=https://... npx playwright test --config playwright.deployed.config.ts
const { APP_ADDRESS: baseURL } = process.env
if (!baseURL) throw new Error('Set APP_ADDRESS to the version to try.')

const phones = shared.projects!.filter(({ name }) => name === 'android' || name === 'iphone')

export default defineConfig({
  testDir: 'tests/deployed',
  forbidOnly: !!process.env.CI,
  timeout: 45_000,
  expect: { timeout: 15_000 },
  // The internet sometimes hiccups. Something that is really broken fails three times.
  retries: 2,
  reporter: 'list',
  use: { ...shared.use, trace: 'off' },
  projects: phones.map(({ name, use }) => ({ name, use: { ...use, baseURL } })),
})
