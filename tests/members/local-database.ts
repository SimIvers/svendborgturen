import type { TestProject } from 'vitest/node'
import { localConnection, type Connection } from '../../supabase/local/connection'
import { waitForEmailText } from '../emails'

declare module 'vitest' {
  interface ProvidedContext {
    database: Connection
  }
}

export default async function setup(project: TestProject) {
  const database = localConnection()
  await waitForEmailText(database)
  project.provide('database', database)
}
