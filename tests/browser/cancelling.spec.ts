import { expect, test, type Page } from '@playwright/test'
import { madeUpName } from '../made-up-people'
import { expectAccessible } from './accessibility'
import { bookTrip, cancelTrip, postTrips, setClock, signIn } from './people'

const now = '2026-03-02T06:00:00+01:00'
const tomorrow = { day: '2026-03-03', departure: '07:30' }
const soon = { day: '2026-03-02', departure: '06:30' }

const driving = (page: Page) => page.getByRole('region', { name: 'Du kører' }).getByRole('article')
const joined = (page: Page) => page.getByRole('region', { name: 'Du er passager' }).getByRole('article')
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Aflys din tur?' })
const askToCancel = (page: Page) => driving(page).getByRole('button', { name: /^Aflys turen/ }).first().click()
const confirm = (page: Page) => sheet(page).getByRole('button', { name: 'Aflys turen' }).click()

/** Moves both clocks on to 06.30 and opens My trips again. */
async function departed(page: Page) {
  const time = '2026-03-02T06:30:00+01:00'
  await page.clock.setFixedTime(time)
  await page.route('**/rest/v1/**', (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-test-clock': time } }),
  )
  await page.getByRole('link', { name: 'Find ture' }).click()
  await page.getByRole('link', { name: 'Mine ture' }).click()
}

async function openMyTrips(page: Page, login: { email: string; password: string }) {
  await page.goto('/log-ind')
  await signIn(page, login)
  await page.getByRole('link', { name: 'Mine ture' }).click()
}

/** Opens My trips as the driver of new trips. These people have booked the first one. */
async function openAsDriver(page: Page, passengers: string[], trips = [tomorrow]) {
  const driver = madeUpName()
  const login = await postTrips(driver, now, trips)
  for (const name of passengers) await bookTrip(driver, now, name)
  await openMyTrips(page, login)
  await expect(driving(page)).toHaveCount(trips.length)
  return driver
}

test.beforeEach(({ page }) => setClock(page, now))

test('a driver cancels a trip with a message, and can still reach the passengers', async ({ page }) => {
  const passenger = madeUpName()
  const driver = await openAsDriver(page, [passenger], [tomorrow, { day: '2026-03-04', departure: '07:30' }])

  await askToCancel(page)
  await expect(sheet(page)).toContainText('Tirsdag 3. marts (i morgen)')
  await expect(sheet(page)).toContainText('1 passager har en plads.')
  await expect(sheet(page)).not.toContainText('kort tid til afgang')
  await expect(sheet(page).getByRole('heading', { name: 'Aflys din tur?' })).toBeFocused()
  await expectAccessible(page)
  await sheet(page).getByLabel('Besked til passagererne (valgfri)').fill('Bilen er gået i stykker.')
  await confirm(page)

  await expect(page.getByRole('status')).toHaveText('Din tur er aflyst.')
  await expect(page.getByRole('status')).toBeFocused()
  await expect(sheet(page)).toHaveCount(0)
  // It keeps its place before the later trip.
  const card = driving(page).first()
  await expect(card).toContainText('Aflyst')
  await expect(card).toContainText('Bilen er gået i stykker.')
  await expect(card).toContainText('Passagerer med notifikationer får besked. Ring eller skriv, hvis du vil være sikker.')
  await expect(card.getByRole('link', { name: `Ring til ${passenger}` })).toHaveAttribute('href', 'tel:12345678')
  await expect(card.getByRole('link', { name: /^Ændr/ })).toHaveCount(0)
  await expect(card.getByRole('button')).toHaveCount(0)
  await expect(driving(page)).toHaveCount(2)
  await expect(driving(page).nth(1)).not.toContainText('Aflyst')
  await expectAccessible(page)

  await page.getByRole('link', { name: 'Find ture' }).click()
  await expect(page.getByRole('article').filter({ hasText: driver })).toHaveCount(1)
})

test('a passenger sees that the trip is cancelled, until departure', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const driver = madeUpName()
  const other = madeUpName()
  const driverLogin = await postTrips(driver, now, [soon])
  const login = await bookTrip(driver, now)
  await bookTrip(driver, now, other)
  await cancelTrip(driverLogin, now, 'Jeg er blevet syg.')

  await openMyTrips(page, login)

  await expect(joined(page)).toContainText('Aflyst')
  await expect(joined(page)).toContainText('Jeg er blevet syg.')
  await expect(joined(page)).toContainText(`Også med: ${other}`)
  await expect(joined(page).getByRole('link', { name: `Ring til ${driver}` })).toBeVisible()
  await expect(joined(page).getByRole('button')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  await expectAccessible(page)

  await departed(page)
  await expect(page.getByText('Du har ikke booket en plads.')).toBeVisible()
  await expect(joined(page)).toHaveCount(0)
})

test('close to departure, the driver is advised to call the passengers', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const passenger = madeUpName()
  await openAsDriver(page, [passenger], [soon])

  await askToCancel(page)

  await expect(sheet(page).getByRole('note')).toContainText('Ring eller skriv også til dine passagerer')
  await expect(sheet(page).getByRole('link', { name: `Ring til ${passenger}` })).toBeVisible()
  expect(await sheet(page).evaluate((dialog) => dialog.scrollWidth - dialog.clientWidth)).toBe(0)
  await expectAccessible(page)
  await confirm(page)
  await expect(page.getByRole('status')).toHaveText('Din tur er aflyst.')
})

test('without passengers there is nobody to write to or call', async ({ page }) => {
  await openAsDriver(page, [], [soon])
  await askToCancel(page)

  await expect(sheet(page)).toContainText('Turen forsvinder fra Find ture med det samme.')
  await expect(sheet(page).getByRole('textbox')).toHaveCount(0)
  await expect(sheet(page).getByRole('note')).toHaveCount(0)
  await confirm(page)

  await expect(driving(page)).toContainText('Aflyst')
  await expect(driving(page)).not.toContainText('Ring eller skriv')
})

test('a driver who changes their mind keeps the trip', async ({ page }) => {
  await openAsDriver(page, [])
  await askToCancel(page)

  await sheet(page).getByRole('button', { name: 'Behold turen' }).click()

  await expect(sheet(page)).toHaveCount(0)
  await expect(driving(page).getByRole('button', { name: /^Aflys turen/ })).toBeFocused()
  await expect(driving(page)).not.toContainText('Aflyst')
})

test('a trip that has departed can’t be cancelled', async ({ page }) => {
  await openAsDriver(page, [], [soon])

  await departed(page)

  await expect(driving(page)).toBeVisible()
  await expect(driving(page).getByRole('button', { name: /^Aflys turen/ })).toHaveCount(0)
})

test('a driver whose answer got lost is told that the trip is cancelled', async ({ page }) => {
  await openAsDriver(page, [madeUpName()])
  await askToCancel(page)
  await page.route('**/rpc/cancel_trip', async (route) => {
    await route.fetch({ headers: { ...route.request().headers(), 'x-test-clock': now } })
    await route.abort()
  })
  await confirm(page)
  await expect(sheet(page).getByRole('alert')).toContainText('Vi kan ikke få forbindelse')
  await page.unroute('**/rpc/cancel_trip')

  await confirm(page)

  await expect(page.getByRole('status')).toHaveText('Din tur er aflyst.')
  await expect(driving(page)).toContainText('Aflyst')
})

test('a passenger who tries to leave a trip that was just cancelled is told so', async ({ page }) => {
  const driver = madeUpName()
  const driverLogin = await postTrips(driver, now, [tomorrow])
  await openMyTrips(page, await bookTrip(driver, now))
  await joined(page).getByRole('button', { name: 'Afmeld min plads' }).click()
  await cancelTrip(driverLogin, now)

  const question = page.getByRole('dialog', { name: 'Afmeld din plads?' })
  await question.getByRole('button', { name: 'Afmeld plads' }).click()
  await expect(question.getByRole('alert')).toHaveText('Turen er aflyst.')
  await question.getByRole('button', { name: 'Luk' }).click()

  await expect(joined(page)).toContainText('Aflyst')
})

test('when the cancelled trips can’t be fetched, the planned ones are shown, and nothing wrong is said', async ({ page }) => {
  await page.route('**/rest/v1/cancelled_trips*', (route) => route.abort())
  await openAsDriver(page, [])

  await expect(page.getByRole('alert')).toContainText('Vi kan ikke få forbindelse')
  await expect(page.getByText('Du har ikke booket en plads.')).toHaveCount(0)

  await page.unroute('**/rest/v1/cancelled_trips*')
  await page.getByRole('button', { name: 'Prøv igen' }).click()
  await expect(page.getByText('Du har ikke booket en plads.')).toBeVisible()
})
