import { defineConfig } from '@playwright/test'
import { localConnection } from './supabase/local/connection'
import { android, danish, iphone } from './tests/phones'

const live = 'http://127.0.0.1:4173'
const test = 'http://127.0.0.1:4174'

// Each test worker reads this file again. They get the answer from the first time.
process.env.TEST_DATABASE ??= JSON.stringify(localConnection())
const { url, publicKey } = JSON.parse(process.env.TEST_DATABASE)

// The finished build in Cloudflare's own server, so the tests see the same files and settings that members get.
const host = (version: string, address: string, more = {}) => ({
  command: `npm run build:${version} && npx wrangler dev --env ${version} --ip 127.0.0.1 --port ${new URL(address).port} --inspector-port 0 --persist-to .wrangler/${version}`,
  url: address,
  env: { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLIC_KEY: publicKey, VITE_ADDRESS_SEARCH_CODE: 'made-up-code', VITE_SENTRY_DSN: 'https://made-up-key@reports.example.com/42', VITE_RELEASE: 'made-up-release', ...more },
  reuseExistingServer: false,
})

/** These have a project of their own below. Only the test version has the check for people, so that both ways are tried. */
const special = ['whole-story.spec.ts', 'test-version.spec.ts', 'human-check.spec.ts', 'older-iphone.spec.ts']

export default defineConfig({
  testDir: 'tests/browser',
  forbidOnly: !!process.env.CI,
  // GitHub's computers are sometimes half as fast. Each step in a test still has only 5 seconds.
  timeout: process.env.CI ? 30_000 : 15_000,
  // A release repeats tests that were green on the pull request, so one that fails gets a second try there.
  // Something that is really broken fails twice. A pull request gets no second try, so that unsteady tests are mended.
  retries: ['push', 'workflow_dispatch'].includes(process.env.GITHUB_EVENT_NAME ?? '') ? 1 : 0,
  globalSetup: './tests/browser/setup.ts',
  reporter: 'list',
  use: {
    ...danish,
    // When a test fails at GitHub, the run has these to download. See docs/testing.md.
    screenshot: 'only-on-failure',
    trace: process.env.CI ? 'retain-on-failure' : 'off',
  },
  projects: [
    { name: 'android', use: { ...android, baseURL: live }, testIgnore: special },
    { name: 'iphone', use: { ...iphone, baseURL: live }, testIgnore: special },
    // Opens an Android phone by itself too.
    { name: 'whole story', use: { ...iphone, baseURL: live }, testMatch: 'whole-story.spec.ts' },
    // Uses an old engine in a container of its own, and only borrows the app and the database from here.
    { name: 'older iphone', use: { baseURL: live }, testMatch: 'older-iphone.spec.ts' },
    { name: 'test version', use: { ...android, baseURL: test }, testMatch: ['test-version.spec.ts', 'human-check.spec.ts'] },
  ],
  webServer: [host('live', live), host('test', test, { VITE_TURNSTILE_SITE_KEY: 'made-up-site-key' })],
})
