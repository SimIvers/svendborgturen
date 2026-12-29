import { execFile } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { expect, onTestFinished, test } from 'vitest'

// The keys that the owner pastes at GitHub, as a release reads them. See scripts/release-keys.sh. All are made up.

const run = promisify(execFile)
const key = 'a-made-up-key-that-is-long-enough-for-this'

/** Releases to test with stand-ins for the internet and the database, and stops where the database would change. */
async function release(keys: Record<string, string>) {
  const folder = mkdtempSync(join(tmpdir(), 'release-keys-'))
  onTestFinished(() => rmSync(folder, { recursive: true }))
  const settings = '{"mailer_autoconfirm":false,"phone_autoconfirm":false,"external":{"anonymous_users":false}}'
  writeFileSync(join(folder, 'curl'), `#!/bin/sh\necho '${settings}'\n`, { mode: 0o755 })
  writeFileSync(
    join(folder, 'npx'),
    `#!/bin/sh\nprintf '%s' "$FIGURES_KEY" >'${folder}/figures-key'\nexit 1\n`,
    { mode: 0o755 },
  )
  const { stdout } = await run('scripts/release.sh', ['test'], {
    env: {
      PATH: `${folder}:${process.env.PATH}`,
      CLOUDFLARE_ACCOUNT_ID: 'made-up',
      CLOUDFLARE_API_TOKEN: 'made-up',
      DATABASE_ADDRESS: 'postgresql://postgres.madeup:[YOUR-PASSWORD]@database.example:5432/postgres',
      DATABASE_PASSWORD: 'made-up',
      SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_madeup',
      ...keys,
    },
  }).catch((error: { stdout: string }) => error)
  const reached = join(folder, 'figures-key')
  return {
    said: stdout,
    databaseTouched: existsSync(reached),
    figuresKey: existsSync(reached) ? (await run('cat', [reached])).stdout : undefined,
  }
}

test('a key that was copied with a line break or spaces around it works', async () => {
  for (const FIGURES_KEY of [`${key}\n`, ` ${key}\r\n`, key]) {
    const { said, figuresKey } = await release({ FIGURES_KEY })
    expect(said).not.toContain('::error::')
    expect(figuresKey).toBe(key)
  }
})

test('a key that is wrong stops the release before the database is changed', async () => {
  const wrongKeys: Record<string, string>[] = [{ FIGURES_KEY: 'too-short' }, { FIGURES_KEY: `${key} ${key}` }, { FEEDBACK_TOKEN: 'made-up' }]
  for (const wrong of wrongKeys) {
    const { said, databaseTouched } = await release(wrong)
    expect(said).toContain(`::error::${Object.keys(wrong)[0]} must be`)
    expect(databaseTouched).toBe(false)
  }
})

test('a release goes on without the keys that the app works without', async () => {
  const { said, databaseTouched } = await release({ FIGURES_KEY: '', FEEDBACK_TOKEN: ' \n' })
  expect(said).not.toContain('::error::')
  expect(databaseTouched).toBe(true)
})
