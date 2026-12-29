import { expect, test, type Page } from '@playwright/test'
import { madeUpName } from '../made-up-people'
import { bookTrip, cancelTrip, nextMorning, postTrips, setClock, signIn, signInNewMember } from './people'

const now = '2026-03-02T06:00:00+01:00'

/** From now on, the server says that it has another release than the one that is open. */
const release = (page: Page) => page.route('**/release.txt', (route) => route.fulfill({ body: 'a-newer-release' }))

/** Leaves a mark on the open page. It is gone once the app has been opened again. */
const mark = (page: Page) => page.evaluate(() => void document.documentElement.setAttribute('data-first', ''))
const isStillOpen = (page: Page) => page.evaluate(() => document.documentElement.hasAttribute('data-first'))
const expectOpenedAgain = (page: Page) =>
  // The question itself fails while the page is being replaced.
  expect.poll(() => isStillOpen(page).catch(() => true)).toBe(false)

/** What happens when someone comes back to the app from another one. Waits until the app has asked about releases. */
async function comeBack(page: Page) {
  const asked = page.waitForEvent('requestfinished', (request) => request.url().endsWith('/release.txt'))
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await asked
}

async function expectLeftAlone(page: Page) {
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 500)))
  expect(await isStillOpen(page)).toBe(true)
}

test('someone who comes back to an open app gets the new release, on the same screen', async ({ page }) => {
  await signInNewMember(page)
  await page.getByRole('link', { name: 'Min profil' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Min profil' })).toBeVisible()
  await mark(page)

  await release(page)
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))

  await expectOpenedAgain(page)
  await expect(page.getByRole('heading', { level: 1, name: 'Min profil' })).toBeVisible()
})

test('the app stays open when there is nothing new', async ({ page }) => {
  await signInNewMember(page)
  await mark(page)

  await comeBack(page)

  await expectLeftAlone(page)
})

test('the app stays open when the server does not answer properly', async ({ page }) => {
  await signInNewMember(page)
  await mark(page)

  await page.route('**/release.txt', (route) => route.fulfill({ status: 503, body: 'Try again later' }))
  await comeBack(page)

  await expectLeftAlone(page)
})

test('a form that is being filled in is left alone, and the new release comes afterwards', async ({ page }) => {
  await signInNewMember(page)
  await page.getByRole('link', { name: 'Min profil' }).click()
  await page.getByRole('link', { name: 'Skift adgangskode' }).click()
  const field = page.locator('input[type="password"]').first()
  await field.fill('something-half-written')
  await mark(page)

  await release(page)
  await comeBack(page)
  await expectLeftAlone(page)
  await expect(field).toHaveValue('something-half-written')

  await page.getByRole('button', { name: 'Tilbage' }).click()
  await expectOpenedAgain(page)
  await expect(page.getByRole('heading', { level: 1, name: 'Min profil' })).toBeVisible()
})

test('someone who is booking can finish, and is still told that it worked', async ({ page }) => {
  const driver = madeUpName()
  await postTrips(driver, now, [nextMorning])
  await setClock(page, now)
  await signInNewMember(page)
  await page.getByRole('article').filter({ hasText: driver }).getByRole('button').first().click()
  await mark(page)

  await release(page)
  await comeBack(page)
  await expectLeftAlone(page)

  await page.getByRole('dialog').getByRole('button', { name: 'Book plads' }).click()
  await expectOpenedAgain(page)
  await expect(page.locator('.saved')).not.toBeEmpty()
  await expect(page.getByRole('region', { name: 'Du er passager' })).toContainText(driver)
})

test('the number of the driver they have just left stays on the screen', async ({ page }) => {
  const driver = madeUpName()
  await postTrips(driver, now, [nextMorning])
  const login = await bookTrip(driver, now)
  await setClock(page, now)
  await page.goto('/log-ind')
  await signIn(page, login)
  await page.getByRole('link', { name: 'Mine ture' }).click()
  await page.getByRole('button', { name: 'Afmeld min plads' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Afmeld plads' }).click()
  await expect(page.getByRole('main')).toContainText(driver)
  await mark(page)

  await release(page)
  await comeBack(page)

  await expectLeftAlone(page)
  await expect(page.getByRole('main')).toContainText(driver)
})

test('news that is only shown once stays on the screen', async ({ page }) => {
  const driver = madeUpName()
  const driverLogin = await postTrips(driver, now, [nextMorning])
  const login = await bookTrip(driver, now)
  await setClock(page, now)
  await page.goto('/log-ind')
  await signIn(page, login)
  await expect(page.getByRole('heading', { level: 1, name: 'Find ture' })).toBeVisible()
  await cancelTrip(driverLogin, now)
  await page.reload()
  await expect(page.locator('.news')).toBeVisible()
  await mark(page)
  await release(page)

  // It counts as seen from here on.
  await page.getByRole('link', { name: /Mine ture/ }).click()
  await expect(page.getByRole('main').locator('.news')).toBeVisible()
  await comeBack(page)

  await expectLeftAlone(page)
  await expect(page.getByRole('main').locator('.news')).toBeVisible()
})
