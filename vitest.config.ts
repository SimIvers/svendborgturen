import { defineConfig } from 'vitest/config'

// Every new trip alerts every member, so the tests of notifications run on their own, after the others.
const alone = 'tests/members/notifications.test.ts'
// The clean-up covers everyone's trips and accounts, so it can't share the database with other tests either.
const cleanUp = 'tests/members/clean-up.test.ts'
// It copies the whole database, and starts a second one to restore the copy into.
const backup = 'tests/members/backup.test.ts'
// It counts everyone who signs up, also those in other tests.
const memberStatistics = 'tests/members/member-statistics.test.ts'
// The same goes for the owner's totals.
const figures = 'tests/members/figures.test.ts'
// And for the emails to the owner about new members.
const newMembers = 'tests/members/new-members.test.ts'
const shared = { globalSetup: 'tests/members/local-database.ts' }

export default defineConfig({
  test: {
    projects: [
      {
        test: { ...shared, name: 'members', include: ['tests/members/*.test.ts'], exclude: [alone, cleanUp, backup, memberStatistics, figures, newMembers], sequence: { groupOrder: 0 } },
      },
      { test: { ...shared, name: 'notifications', include: [alone], sequence: { groupOrder: 1 } } },
      { test: { ...shared, name: 'clean-up', include: [cleanUp], sequence: { groupOrder: 2 } } },
      { test: { ...shared, name: 'backup', include: [backup], sequence: { groupOrder: 3 } } },
      { test: { ...shared, name: 'member-statistics', include: [memberStatistics], sequence: { groupOrder: 4 } } },
      { test: { ...shared, name: 'figures', include: [figures], sequence: { groupOrder: 5 } } },
      { test: { ...shared, name: 'new-members', include: [newMembers], sequence: { groupOrder: 6 } } },
    ],
  },
})
