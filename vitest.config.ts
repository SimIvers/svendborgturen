import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { dir: 'tests/members', globalSetup: 'tests/members/local-database.ts' },
})
