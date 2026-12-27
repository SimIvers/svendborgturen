import { expect, test, type Page } from '@playwright/test'
import { madeUpName } from '../made-up-people'
import { expectAccessible } from './accessibility'
import { bookTrip, postTrips, setClock, signIn } from './people'

const now = '2026-03-02T06:00:00+01:00'
const tomorrow = { day: '2026-03-03', departure: '07:30' }

const card = (page: Page, driver: string) => page.getByRole('article').filter({ hasText: driver })
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Afmeld din plads?' })
const askToLeave = (page: Page, driver: string) =>
  card(page, driver).getByRole('button', { name: 'Afmeld min plads' }).click()
const confirm = (page: Page) => sheet(page).getByRole('button', { name: 'Afmeld plads' }).click()

/** Opens My trips as a passenger on a new trip. Returns the driver's name. */
async function openMyTrips(page: Page, trip: { day: string; departure: string; seats?: number } = tomorrow) {
  const driver = madeUpName()
  await postTrips(driver, now, [trip])
  const login = await bookTrip(driver, now)
  await page.goto('/log-ind')
  await signIn(page, login)
  await page.getByRole('link', { name: 'Mine ture' }).click()
  await expect(card(page, driver)).toBeVisible()
  return driver
}

test.beforeEach(({ page }) => setClock(page, now))

test('a passenger leaves a trip with a message, and can book it again', async ({ page }) => {
  const driver = await openMyTrips(page, { ...tomorrow, seats: 1 })

  await askToLeave(page, driver)
  await expect(sheet(page)).toContainText('Tirsdag 3. marts (i morgen)')
  await expect(sheet(page)).toContainText(driver)
  await expect(sheet(page)).not.toContainText('kort tid til afgang')
  // Not the message, because the phone's keyboard would then cover the question.
  await expect(sheet(page).getByRole('heading', { name: 'Afmeld din plads?' })).toBeFocused()
  await expectAccessible(page)
  await sheet(page).getByLabel('Besked til chaufføren (valgfri)').fill('Mit møde er aflyst.')
  const sent = page.waitForRequest('**/rpc/leave_trip')
  await confirm(page)

  expect((await sent).postDataJSON()).toMatchObject({ message: 'Mit møde er aflyst.' })
  await expect(page.getByRole('status')).toHaveText('Du er afmeldt turen.')
  await expect(page.getByRole('status')).toBeFocused()
  await expect(sheet(page)).toHaveCount(0)
  await expect(card(page, driver)).toHaveCount(0)
  await expectAccessible(page)

  await page.getByRole('link', { name: 'Find ture' }).click()
  await expect(card(page, driver)).toContainText('1 ledig plads')
  await card(page, driver).getByRole('button', { name: 'Book plads' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Book plads' }).click()
  await expect(page.getByRole('status')).toHaveText('Du har fået en plads.')
  await expect(card(page, driver)).toBeVisible()
})

test('a passenger who changes their mind keeps the seat', async ({ page }) => {
  const driver = await openMyTrips(page)
  await askToLeave(page, driver)

  await sheet(page).getByRole('button', { name: 'Behold pladsen' }).click()

  await expect(sheet(page)).toHaveCount(0)
  await expect(card(page, driver).getByRole('button', { name: 'Afmeld min plads' })).toBeFocused()
})

test('close to departure, the passenger is advised to call the driver before leaving', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const driver = await openMyTrips(page, { day: '2026-03-02', departure: '06:30' })

  await askToLeave(page, driver)

  await expect(sheet(page).getByRole('note')).toContainText('Ring eller skriv til chaufføren')
  await expect(sheet(page).getByRole('link', { name: `Ring til ${driver}` })).toHaveAttribute('href', 'tel:12345678')
  await expect(sheet(page).getByRole('link', { name: `Send sms til ${driver}` })).toBeVisible()
  expect(await sheet(page).evaluate((dialog) => dialog.scrollWidth - dialog.clientWidth)).toBe(0)
  await expectAccessible(page)
  await confirm(page)
  await expect(page.getByRole('status')).toHaveText('Du er afmeldt turen.')
})

test('a trip that has departed stays in My trips, but can’t be left', async ({ page }) => {
  const driver = await openMyTrips(page, { day: '2026-03-02', departure: '06:30' })
  await askToLeave(page, driver)
  // Only the database's clock moves on, like when the phone's clock is slow.
  await page.route('**/rest/v1/**', (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-test-clock': '2026-03-02T06:30:00+01:00' } }),
  )
  await confirm(page)
  await expect(sheet(page).getByRole('alert')).toHaveText('Turen er kørt, så du kan ikke afmelde dig længere.')
  await expect(sheet(page).getByRole('button', { name: 'Afmeld plads' })).toHaveCount(0)
  await sheet(page).getByRole('button', { name: 'Luk' }).click()

  await page.clock.setFixedTime('2026-03-02T06:30:00+01:00')
  await page.getByRole('link', { name: 'Find ture' }).click()
  await page.getByRole('link', { name: 'Mine ture' }).click()

  await expect(card(page, driver)).toBeVisible()
  await expect(card(page, driver).getByRole('button', { name: 'Afmeld min plads' })).toHaveCount(0)
})

test('a passenger whose answer got lost keeps their message, and is told that they have left', async ({ page }) => {
  const driver = await openMyTrips(page)
  await askToLeave(page, driver)
  const message = sheet(page).getByLabel('Besked til chaufføren (valgfri)')
  await message.fill('Jeg er syg.')
  await page.route('**/rpc/leave_trip', async (route) => {
    await route.fetch({ headers: { ...route.request().headers(), 'x-test-clock': now } })
    await route.abort()
  })
  await confirm(page)
  await expect(sheet(page).getByRole('alert')).toContainText('Vi kan ikke få forbindelse')
  await expect(message).toHaveValue('Jeg er syg.')
  await page.unroute('**/rpc/leave_trip')

  await confirm(page)

  await expect(page.getByRole('status')).toHaveText('Du er afmeldt turen.')
  await expect(card(page, driver)).toHaveCount(0)
})
