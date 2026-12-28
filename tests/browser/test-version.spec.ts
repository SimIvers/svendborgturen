import { expect, test, type Page } from '@playwright/test'
import { expectAccessible } from './accessibility'
import { madeUpEmail } from '../emails'
import { codeFor, signInNewMember } from './people'

test.beforeEach(({ page }) => page.route('https://challenges.cloudflare.com/**', (route) => route.abort()))

test('every tab is clearly marked as a test', async ({ page }) => {
  await signInNewMember(page)
  for (const address of ['/find-ture', '/mine-ture', '/min-profil']) {
    await page.goto(address)

    await expect(page.getByRole('banner')).toContainText('Testversion')
    await expect(page.getByRole('banner')).toBeInViewport()
    await expectAccessible(page)
  }
})

test('a visitor sees that it is a test before signing up', async ({ page }) => {
  await page.goto('/opret-profil')

  await expect(page.getByRole('heading', { name: 'Hvad er din e-mail?' })).toBeVisible()
  await expect(page.getByRole('banner')).toContainText('Testversion')
  await expectAccessible(page)
})

test('search engines are asked to leave the test version out', async ({ page }) => {
  await page.goto('/')

  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
})

test('the test version has its own icon on the home screen and in the browser tab', async ({ page, request }) => {
  await page.goto('/')
  const icon = async (rel: string) => (await page.locator(`link[rel="${rel}"]`).getAttribute('href'))!
  const manifest = async (address: string) => (await request.get(address)).json()
  const own = await manifest(await icon('manifest'))
  const live = await manifest('/app-live.webmanifest')
  const picture = async (address: string) => {
    const response = await request.get(address)
    expect(response.headers()['content-type']).toBe('image/png')
    return response.body()
  }

  for (const [index, { src }] of own.icons.entries()) {
    const same = (await picture(src)).equals(await picture(live.icons[index].src))
    expect(same, `${src} looks like live`).toBe(false)
  }
  expect(await icon('apple-touch-icon')).toBe('/apple-touch-icon-test.png')
  expect(await icon('icon')).toBe('/tab-icon-test.png')
  await picture(await icon('apple-touch-icon'))
  await picture(await icon('icon'))
})

async function signUp(page: Page, email: string) {
  await page.getByRole('link', { name: 'Opret profil' }).click()
  await expect(page.getByText('Skriv en e-mail, der er på listen over tilladte adresser.')).toBeVisible()
  await expectAccessible(page)
  await page.getByLabel('E-mail').fill(email)
  await page.getByRole('button', { name: 'Send kode' }).click()
  await page.getByLabel('Kode').fill(await codeFor(email))
  await page.getByRole('button', { name: 'Fortsæt' }).click()
  await expect(page.getByRole('heading', { name: 'Vælg en adgangskode' })).toBeVisible()
}

test('the sign-up works as on live, with an emailed code, and can be started over', async ({ page }) => {
  await page.goto('/')
  await signUp(page, madeUpEmail())

  await page.getByRole('button', { name: 'Start forfra' }).click()
  await expect(page.getByRole('heading', { name: 'Kør sammen til toget' })).toBeVisible()
  await signUp(page, madeUpEmail())
})

test('any 6 digits are not enough', async ({ page }) => {
  const email = madeUpEmail()
  await page.goto('/opret-profil')
  await page.getByLabel('E-mail').fill(email)
  await page.getByRole('button', { name: 'Send kode' }).click()
  await page.getByLabel('Kode').fill((await codeFor(email)) === '123456' ? '654321' : '123456')
  await page.getByRole('button', { name: 'Fortsæt' }).click()

  await expect(page.getByRole('alert')).toContainText('Koden er forkert eller for gammel')
})

test('an email that the owner has not allowed is explained', async ({ page }) => {
  // The answer from worker/emails.ts, as Supabase passes it on.
  await page.route('**/auth/v1/otp*', (route) =>
    route.fulfill({ status: 403, json: { code: 403, error_code: 'unknown', msg: 'test_email_not_allowed' } }),
  )
  await page.goto('/opret-profil')
  await page.getByLabel('E-mail').fill('asta@example.com')
  await page.getByRole('button', { name: 'Send kode' }).click()

  await expect(page.getByRole('alert')).toHaveText('Testversionen må ikke skrive til den adresse. Brug en fra listen ALLOWED_EMAILS hos GitHub.')
})

test('starting over does not interrupt someone who is already on their way, even when signing out is slow', async ({
  page,
}) => {
  await signInNewMember(page)
  let finishSigningOut = () => {}
  await page.route('**/auth/v1/logout*', async (route) => {
    await new Promise<void>((resolve) => (finishSigningOut = resolve))
    await route.continue()
  })
  const signingOut = page.waitForRequest('**/auth/v1/logout*')
  await page.getByRole('button', { name: 'Start forfra' }).click()
  await page.getByRole('link', { name: 'Opret profil' }).click()
  await signingOut

  const signedOut = page.waitForResponse('**/auth/v1/logout*')
  finishSigningOut()
  await signedOut
  await page.getByLabel('E-mail').fill(madeUpEmail())
  await page.getByRole('button', { name: 'Send kode' }).click()

  await expect(page.getByRole('heading', { name: 'Skriv koden' })).toBeVisible()
  await expect(page).toHaveURL(/kode$/)
})
