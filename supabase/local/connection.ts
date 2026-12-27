import { execFileSync } from 'node:child_process'

export interface Connection {
  url: string
  publicKey: string
  secretKey: string
  /** The database itself, with every right. Only for the scripts that make and restore backups. */
  databaseUrl: string
  /** Where emails end up on this computer, instead of being sent. */
  mailUrl: string
}

/** Finds the database running on this computer, so no address or key is written in the code.
 * `folder` is where another one than the usual keeps its settings. */
export function localConnection(folder = '.'): Connection {
  let status: Record<string, string>
  try {
    status = JSON.parse(
      execFileSync('npx', ['supabase', 'status', '--output', 'json', '--workdir', folder], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }),
    )
  } catch {
    throw new Error('The local database is not running. Start it with: npm run db:start')
  }
  return {
    url: status.API_URL!,
    publicKey: status.PUBLISHABLE_KEY!,
    secretKey: status.SECRET_KEY!,
    databaseUrl: status.DB_URL!,
    mailUrl: status.MAILPIT_URL!,
  }
}
