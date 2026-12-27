import { defineConfig } from 'vitest/config'

// Every new trip alerts every member, so the tests of notifications run on their own, after the others.
const alone = 'tests/members/notifications.test.ts'
const shared = { globalSetup: 'tests/members/local-database.ts' }

export default defineConfig({
  test: {
    projects: [
      {
        test: { ...shared, name: 'members', include: ['tests/members/*.test.ts'], exclude: [alone], sequence: { groupOrder: 0 } },
      },
      { test: { ...shared, name: 'notifications', include: [alone], sequence: { groupOrder: 1 } } },
    ],
  },
})
