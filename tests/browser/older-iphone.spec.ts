import { expect, test } from '@playwright/test'
import { execFile } from 'node:child_process'
import { copyFile } from 'node:fs/promises'
import { promisify } from 'node:util'
import { createMember, madeUpName } from '../made-up-people'
import { database, postTrips } from './people'

const run = promisify(execFile)

// The other tests use the newest version of Safari's engine. This is the oldest one that the app is made for.
// Playwright can't start an old engine itself, so this opens the one in Playwright's own container from March 2022.
const playwright = '1.20.0'

test('someone with an older iPhone can open the app and book a seat', async ({ baseURL }, info) => {
  test.setTimeout(240_000)
  const driver = madeUpName()
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  await postTrips(driver, new Date().toISOString(), [{ day: tomorrow, departure: '12:00' }])
  const visit = { address: baseURL, driver, ...(await createMember(database())) }

  const folder = info.outputPath('older-iphone')
  await run('npm', ['install', '--prefix', folder, '--no-audit', '--no-fund', `playwright-core@${playwright}`])
  await copyFile('tests/browser/older-iphone.cjs', `${folder}/visit.cjs`)
  const { stdout } = await run('docker', [
    ...['run', '--rm', '--network', 'host', '--ipc', 'host', '--volume', `${folder}:/visit`],
    ...['--env', `VISIT=${JSON.stringify(visit)}`, '--env', 'PICTURE=/visit/last-screen.png'],
    ...[`mcr.microsoft.com/playwright:v${playwright}-focal`, 'node', '/visit/visit.cjs'],
  ])

  expect(JSON.parse(stdout)).toEqual({ safari: '15.4', crashes: [] })
})
