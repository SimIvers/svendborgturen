import { execFileSync } from 'node:child_process'
import type { TestProject } from 'vitest/node'

declare module 'vitest' {
  interface ProvidedContext {
    database: { url: string; publicKey: string; secretKey: string }
  }
}

/** Finds the database running on this computer, so no address or key is written in the code. */
export default function setup(project: TestProject) {
  let status: Record<string, string>
  try {
    status = JSON.parse(
      execFileSync('npx', ['supabase', 'status', '--output', 'json'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }),
    )
  } catch {
    throw new Error('The local database is not running. Start it with: npm run db:start')
  }
  project.provide('database', {
    url: status.API_URL!,
    publicKey: status.PUBLISHABLE_KEY!,
    secretKey: status.SECRET_KEY!,
  })
}
