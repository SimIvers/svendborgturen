import type { Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import type { Connection } from '../../supabase/local/connection'
import { emailedCode } from '../emails'
import { createMember } from '../made-up-people'

export const database = (): Connection => JSON.parse(process.env.TEST_DATABASE!)

export const codeFor = (email: string, count = 1) => emailedCode(database(), email, count)

/** Signs in a new made-up member through the sign-in screen. */
export async function signInNewMember(page: Page) {
  const login = await createMember(database())
  await page.goto('/log-ind')
  await signIn(page, login)
  await page.getByRole('heading', { level: 1, name: 'Find ture' }).waitFor()
  return login
}

export async function signIn(page: Page, { email, password }: { email: string; password: string }) {
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Adgangskode').fill(password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}

/**
 * Stands in for the list of leaked passwords. Returns everything the app sent to it,
 * so a test can check that the password wasn't there.
 */
export async function leakedPasswords(page: Page, leaked: string[] = []) {
  const sent: string[] = []
  const hashes = leaked.map((password) => createHash('sha1').update(password).digest('hex').toUpperCase())
  await page.route('https://api.pwnedpasswords.com/**', async (route) => {
    const request = route.request()
    sent.push([request.url(), JSON.stringify(request.headers()), request.postData()].join('\n'))
    const start = request.url().slice(-5)
    const lines = hashes.filter((hash) => hash.startsWith(start)).map((hash) => `${hash.slice(5)}:42`)
    await route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      body: ['0018A45C4D1DEF81644B54AB7F969B88D65:3', ...lines].join('\r\n'),
    })
  })
  return sent
}
