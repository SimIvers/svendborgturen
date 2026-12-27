import { defineConfig } from 'vitest/config'

// Asks the real services that the app depends on. Run once a day, and not on pull requests: a service that is down
// for a while says nothing about the change.
export default defineConfig({
  test: { include: ['tests/outside/*.test.ts'], retry: { count: 3, delay: 20_000 }, testTimeout: 120_000 },
})
