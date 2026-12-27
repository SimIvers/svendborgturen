import { expect, test, type Page } from '@playwright/test'
import { expectAccessible } from './accessibility'
import { connect } from '../made-up-people'
import { database, leakedPasswords, signInNewMember } from './people'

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

/**
 * Stands in for the setting that only the test version's database has: a new email needs no code.
 * The local database asks for a code, as live does.
 */
async function emailsNeedNoCode(page: Page) {
  await page.route('**/auth/v1/signup*', async (route) => {
    const login = route.request().postDataJSON()
    const { error } = await connect(database(), database().secretKey).auth.admin.createUser({
      email: login.email,
      password: login.password,
      email_confirm: true,
      user_metadata: login.data,
    })
    const response = error
      ? { status: 422, json: { code: 422, error_code: 'user_already_exists', msg: 'User already registered' } }
      : {
          response: await route.fetch({
            url: `${database().url}/auth/v1/token?grant_type=password`,
            postData: { email: login.email, password: login.password },
          }),
        }
    await route.fulfill(response)
  })
}

async function signUpToPassword(page: Page) {
  await page.getByRole('link', { name: 'Opret profil' }).click()
  const email = await page.getByLabel('E-mail').inputValue()
  await page.getByRole('button', { name: 'Send kode' }).click()
  await expect(page.getByText('Skriv 6 tilfældige tal')).toBeVisible()
  await expectAccessible(page)
  await page.getByLabel('Kode').fill('123456')
  await page.getByRole('button', { name: 'Fortsæt' }).click()
  await expect(page.getByRole('heading', { name: 'Vælg en adgangskode' })).toBeVisible()
  return email
}

test('the whole sign-up can be tried with a made-up email, and started over', async ({ page }) => {
  await leakedPasswords(page)
  await emailsNeedNoCode(page)
  await page.goto('/')

  const first = await signUpToPassword(page)
  await page.getByLabel('Adgangskode').fill('k7-Fjord-sejler')
  await page.getByRole('button', { name: 'Fortsæt' }).click()
  await page.getByLabel('Navn').fill('Asta Prøvesen')
  await page.getByLabel('Telefon').fill('12 34 56 78')
  await page.getByLabel('Jeg er 18 år eller ældre').check()
  await page.getByRole('button', { name: 'Opret profil' }).click()
  await page.getByRole('link', { name: 'Ikke nu' }).click()
  await expect(page.getByRole('heading', { name: 'Find ture' })).toBeVisible()

  await page.getByRole('button', { name: 'Start forfra' }).click()
  await expect(page.getByRole('heading', { name: 'Kør sammen til toget' })).toBeVisible()
  const second = await signUpToPassword(page)

  expect(first).toMatch(/@example\.com$/)
  expect(second).not.toBe(first)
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
  await page.getByRole('button', { name: 'Send kode' }).click()

  await expect(page.getByRole('heading', { name: 'Skriv koden' })).toBeVisible()
  await expect(page).toHaveURL(/kode$/)
})

test('an email that has been tried before is explained', async ({ page }) => {
  await emailsNeedNoCode(page)
  await page.goto('/')
  const email = await signUpToPassword(page)
  await page.getByRole('button', { name: 'Start forfra' }).click()
  await page.getByRole('link', { name: 'Opret profil' }).click()

  await page.getByLabel('E-mail').fill(email)
  await page.getByRole('button', { name: 'Send kode' }).click()
  await page.getByLabel('Kode').fill('123456')
  await page.getByRole('button', { name: 'Fortsæt' }).click()

  await expect(page.getByRole('alert')).toContainText('E-mailen er brugt i en tidligere test')
})

test('a database that still asks for a code lets nobody in, and says which setting to change', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Opret profil' }).click()
  await page.getByRole('button', { name: 'Send kode' }).click()
  await page.getByLabel('Kode').fill('123456')
  await page.getByRole('button', { name: 'Fortsæt' }).click()

  await expect(page.getByRole('alert')).toContainText('Confirm email')
})

test("a forgotten password can't be reset yet, and the screen says why", async ({ page }) => {
  await page.goto('/glemt-adgangskode')
  await page.getByLabel('E-mail').fill('asta@example.com')
  await page.getByRole('button', { name: 'Send kode' }).click()

  await expect(page.getByText('du kan ikke nulstille adgangskoden her endnu')).toBeVisible()
  await expectAccessible(page)
  await page.getByRole('button', { name: 'Gem og log ind' }).click()
  await expect(page.getByRole('alert')).toHaveText('Testversionen kan ikke sende koder endnu.')
})
