import { expect, test, type Page } from '@playwright/test'
import { createAccount, details } from '../made-up-people'
import { expectAccessible } from './accessibility'
import { database, leakedPasswords, signIn, signInNewMember } from './people'

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name })
const press = (page: Page, name: string) => page.getByRole('button', { name }).click()
const follow = (page: Page, name: string) => page.getByRole('link', { name }).click()

async function openMyProfile(page: Page) {
  const login = await signInNewMember(page)
  await follow(page, 'Min profil')
  await expect(page.getByText(details.phone)).toBeVisible()
  return login
}

test('a member sees their details and changes their name and phone number', async ({ page }) => {
  const { email } = await openMyProfile(page)
  await expect(page.getByText(details.name)).toBeVisible()
  await expect(page.getByText(email)).toBeVisible()
  await expectAccessible(page)

  await follow(page, 'Redigér')
  await expect(heading(page, 'Redigér profil')).toBeVisible()
  await expect(page.getByLabel('Navn')).toHaveValue(details.name)
  await expect(page.getByText(email)).toBeVisible()
  await expect(page.getByText('Din e-mail kan ikke ændres.')).toBeVisible()
  await expect(page.getByRole('textbox')).toHaveCount(2)
  await expectAccessible(page)
  await page.getByLabel('Navn').fill('Bo Opdigtet')
  await page.getByLabel('Telefon').fill('+45 87654321')
  await press(page, 'Gem')

  await expect(heading(page, 'Min profil')).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('Din profil er gemt.')
  await expect(page.getByText('Bo Opdigtet')).toBeVisible()
  await expect(page.getByText('87 65 43 21', { exact: true })).toBeVisible()
})

test('wrong details are explained together, and nothing is saved', async ({ page }) => {
  await openMyProfile(page)
  await follow(page, 'Redigér')

  await page.getByLabel('Navn').fill(' ')
  await page.getByLabel('Telefon').fill('123456789')
  await press(page, 'Gem')

  await expect(page.getByRole('alert')).toHaveText([
    'Skriv dit navn.',
    'Skriv et dansk telefonnummer med 8 tal.',
  ])
  await page.getByRole('button', { name: 'Tilbage' }).click()
  await expect(page.getByText(details.phone)).toBeVisible()
})

test('a profile that can’t be fetched is explained, and the member can try again', async ({ page }) => {
  await signInNewMember(page)
  await page.route('**/rest/v1/**', (route) => route.abort())

  await follow(page, 'Min profil')
  await expect(page.getByRole('alert')).toContainText('Vi kan ikke få forbindelse')

  await page.unroute('**/rest/v1/**')
  await press(page, 'Prøv igen')
  await expect(page.getByText(details.phone)).toBeVisible()
})

test('a member changes their password and signs in with the new one', async ({ page }) => {
  await leakedPasswords(page, ['sommer2024'])
  const { email, password } = await openMyProfile(page)
  const newPassword = 'k7-Fjord-sejler'

  await follow(page, 'Skift adgangskode')
  await expect(heading(page, 'Skift adgangskode')).toBeVisible()
  await expectAccessible(page)

  const change = async (current: string, next: string) => {
    await page.getByLabel('Nuværende adgangskode').fill(current)
    await page.getByLabel('Ny adgangskode').fill(next)
    await press(page, 'Gem')
  }
  await change('ikke-den-rigtige', newPassword)
  await expect(page.getByRole('alert')).toHaveText('Den nuværende adgangskode er forkert.')
  await expect(page.getByLabel('Nuværende adgangskode')).toBeFocused()
  await change(password, 'kort')
  await expect(page.getByRole('alert')).toHaveText('Adgangskoden skal have mindst 8 tegn.')
  await change(password, 'sommer2024')
  await expect(page.getByRole('alert')).toHaveText('Denne adgangskode er for almindelig. Vælg en anden.')
  await change(password, password)
  await expect(page.getByRole('alert')).toHaveText('Det er den adgangskode, du har nu. Vælg en anden.')
  await change(password, newPassword)

  await expect(heading(page, 'Min profil')).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('Din adgangskode er skiftet.')
  await press(page, 'Log ud')
  await follow(page, 'Log ind')
  await signIn(page, { email, password: newPassword })
  await expect(heading(page, 'Find ture')).toBeVisible()
})

test('someone with a password who has not given their details is not asked for a password again', async ({ page }) => {
  const login = await createAccount(database())
  await page.goto('/log-ind')

  await signIn(page, login)

  await expect(heading(page, 'Fortæl, hvem du er')).toBeVisible()
})

test('the edit screen has a way back when the profile can’t be fetched', async ({ page }) => {
  await openMyProfile(page)
  await page.route('**/rest/v1/**', (route) => route.abort())

  await follow(page, 'Redigér')

  await expect(page.getByRole('alert')).toContainText('Vi kan ikke få forbindelse')
  await expectAccessible(page)
  await press(page, 'Tilbage')
  await expect(heading(page, 'Min profil')).toBeVisible()
})

test('a password that was saved just as the connection was lost counts as changed', async ({ page }) => {
  await leakedPasswords(page)
  const { password } = await openMyProfile(page)
  await follow(page, 'Skift adgangskode')
  await page.getByLabel('Nuværende adgangskode').fill(password)
  await page.getByLabel('Ny adgangskode').fill('k7-Fjord-sejler')
  await page.route('**/auth/v1/user*', async (route) => {
    if (route.request().method() === 'PUT') await route.fetch()
    await route.abort()
  })
  await press(page, 'Gem')
  await expect(page.getByRole('alert')).toContainText('Vi kan ikke få forbindelse')
  await page.unroute('**/auth/v1/user*')

  await press(page, 'Gem')

  await expect(page.getByRole('status')).toHaveText('Din adgangskode er skiftet.')
})
