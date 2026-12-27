import { expect, test, type Page } from '@playwright/test'
import { madeUpEmail } from '../emails'
import { createMember } from '../made-up-people'
import { expectAccessible } from './accessibility'
import { codeFor, database, leakedPasswords, signIn } from './people'

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name })
const press = (page: Page, name: string) => page.getByRole('button', { name }).click()
const newPassword = 'k7-Fjord-sejler'

async function askForCode(page: Page, email: string) {
  await page.goto('/log-ind')
  await page.getByRole('link', { name: 'Glemt adgangskode?' }).click()
  await expect(heading(page, 'Nulstil adgangskode')).toBeVisible()
  await page.getByLabel('E-mail').fill(email)
  await press(page, 'Send kode')
}

async function choose(page: Page, code: string, password: string) {
  await page.getByLabel('Kode', { exact: true }).fill(code)
  await page.getByLabel('Ny adgangskode').fill(password)
  await press(page, 'Gem og log ind')
}

test('a member resets a forgotten password with an emailed code', async ({ page }) => {
  await leakedPasswords(page, ['sommer2024'])
  const { email } = await createMember(database())
  await askForCode(page, email)
  await expect(heading(page, 'Vælg en ny adgangskode')).toBeVisible()
  await expectAccessible(page)
  const code = await codeFor(email)

  // A password that is refused must not use up the code.
  await choose(page, code, 'kort')
  await expect(page.getByRole('alert')).toHaveText('Adgangskoden skal have mindst 8 tegn.')
  await choose(page, code, 'sommer2024')
  await expect(page.getByRole('alert')).toHaveText('Denne adgangskode er for almindelig. Vælg en anden.')
  await choose(page, code === '123456' ? '654321' : '123456', newPassword)
  await expect(page.getByRole('alert')).toContainText('Koden er forkert eller for gammel')
  await choose(page, code, newPassword)

  await expect(heading(page, 'Find ture')).toBeVisible()
  await page.getByRole('link', { name: 'Min profil' }).click()
  await press(page, 'Log ud')
  await page.getByRole('link', { name: 'Log ind' }).click()
  await signIn(page, { email, password: newPassword })
  await expect(heading(page, 'Find ture')).toBeVisible()
})

test('losing the connection after the code is accepted does not mean starting again', async ({ page }) => {
  await leakedPasswords(page)
  const { email } = await createMember(database())
  await askForCode(page, email)
  const code = await codeFor(email)
  await page.route('**/auth/v1/user*', (route) => route.abort())

  await choose(page, code, newPassword)
  await expect(page.getByRole('alert')).toContainText('Vi kan ikke få forbindelse')

  await page.unroute('**/auth/v1/user*')
  await press(page, 'Gem og log ind')
  await expect(heading(page, 'Find ture')).toBeVisible()
})

test("the reset page doesn't tell whether an email has an account", async ({ page }) => {
  const { email } = await createMember(database())
  const seen: string[] = []

  for (const address of [email, madeUpEmail()]) {
    await askForCode(page, address)
    await expect(heading(page, 'Vælg en ny adgangskode')).toBeVisible()
    await codeFor(address) // Both get the same email.
    seen.push((await page.getByRole('main').innerText()).replace(address, ''))
    await askForCode(page, address)
    seen.push(await page.getByRole('alert').innerText())
  }

  expect(seen.slice(2)).toEqual(seen.slice(0, 2))
})

test('someone without an account who resets a password goes on to sign up', async ({ page }) => {
  await leakedPasswords(page)
  const email = madeUpEmail()
  await askForCode(page, email)

  await choose(page, await codeFor(email), newPassword)

  await expect(heading(page, 'Fortæl, hvem du er')).toBeVisible()
})

test('a wrong email is explained before a code is sent', async ({ page }) => {
  await askForCode(page, 'asta')

  await expect(page.getByRole('alert')).toContainText('Skriv en rigtig e-mail')
})

test('a new code works when the first one was used but the password could not be saved', async ({ page }) => {
  await leakedPasswords(page)
  const { email } = await createMember(database())
  await askForCode(page, email)
  await page.route('**/auth/v1/user*', (route) =>
    route.fulfill({
      status: 403,
      headers: { 'access-control-allow-origin': '*' },
      json: { code: 'session_not_found', message: 'Session from session_id claim in JWT does not exist' },
    }),
  )
  await choose(page, await codeFor(email), newPassword)
  await expect(page.getByRole('alert')).toContainText('Noget gik galt')
  await page.unroute('**/auth/v1/user*')

  await expect(async () => {
    await press(page, 'Send en ny kode')
    await expect(page.getByRole('status')).toHaveText('Vi har sendt en ny kode.', { timeout: 500 })
  }).toPass()
  await choose(page, await codeFor(email, 2), newPassword)

  await expect(heading(page, 'Find ture')).toBeVisible()
})
