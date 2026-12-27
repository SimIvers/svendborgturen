import { expect, test, type Page } from '@playwright/test'
import { madeUpName } from '../made-up-people'
import { expectAccessible } from './accessibility'
import { addressSearch, bookTrip, postTrips, setClock, signIn } from './people'

// A Monday.
const now = '2026-03-02T06:00:00+01:00'

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name })
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
const mine = (page: Page) => page.getByRole('region', { name: 'Du kører' }).getByRole('article')
const place = (page: Page) => page.getByRole('combobox', { name: /ssted$/ })
const hour = (page: Page) => page.getByRole('combobox', { name: 'Time' })
const minute = (page: Page) => page.getByRole('combobox', { name: 'Minut' })
const seats = (page: Page) => page.getByRole('group', { name: 'Pladser' })

interface Trip {
  day?: string
  departure?: string
  seats?: number
}

/** Signs in a new driver with one trip, booked by these people, and opens My trips. */
async function openMyTrips(page: Page, passengers: string[] = [], trip: Trip = {}) {
  const driver = madeUpName()
  const login = await postTrips(driver, now, [{ day: '2026-03-03', departure: '07:30', ...trip }])
  for (const name of passengers) await bookTrip(driver, now, name)
  await page.goto('/log-ind')
  await signIn(page, login)
  await page.getByRole('link', { name: 'Mine ture' }).click()
  return driver
}

async function openChange(page: Page) {
  await mine(page).getByRole('link', { name: /^Ændr/ }).click()
  await expect(heading(page, 'Ændr din tur')).toBeVisible()
}

test.beforeEach(async ({ page }) => {
  await setClock(page, now)
  await addressSearch(page)
})

test('a driver changes the day, time, address and seats of a trip nobody has booked', async ({ page }) => {
  await openMyTrips(page)
  await openChange(page)

  // It starts with the trip as it is.
  await expect(page.getByText('Turen går til Nyborg.')).toBeVisible()
  await expect(page.getByRole('radio')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Dato/ })).toContainText('Tirsdag 3. marts (i morgen)')
  await expect(hour(page)).toHaveValue('07')
  await expect(minute(page)).toHaveValue('30')
  await expect(place(page)).toHaveValue('Møllergade 12, 5700 Svendborg')
  await expect(seats(page).getByRole('status')).toHaveText('3')
  await expectAccessible(page)

  await page.getByRole('button', { name: /^Dato/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Onsdag 4. marts' }).click()
  await hour(page).selectOption('08')
  await expect(page.getByText('Ankomst ca. 09.10 ved Nyborg Station.')).toBeVisible()
  await place(page).fill('Bergmannsvej 4')
  await page.getByRole('option', { name: 'Bergmannsvej 4A' }).click()
  await press(page, 'Flere pladser')
  await press(page, 'Gem ændringer')

  await expect(heading(page, 'Mine ture')).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('Din tur er ændret.')
  await expect(mine(page)).toContainText('Onsdag 4. marts')
  await expect(mine(page).getByRole('listitem')).toHaveText([
    '08.30Bergmannsvej 4A, Thurø, 5700 Svendborg',
    'ca. 09.10Nyborg Station',
  ])
  await expect(mine(page)).toContainText('4 ledige pladser')
  await expectAccessible(page)
})

test('with passengers the day is locked, and the driver is told who hears about a new time', async ({ page }) => {
  const passenger = madeUpName()
  await openMyTrips(page, [passenger, madeUpName()])
  await openChange(page)

  await expect(page.getByText('Tirsdag 3. marts (i morgen)')).toBeVisible()
  await expect(page.getByRole('button', { name: /^Dato/ })).toHaveCount(0)
  await expect(page.getByText('Aflys turen, og slå en ny op')).toBeVisible()
  await expect(seats(page)).toContainText('2 er booket')
  await expectAccessible(page)

  // Two seats are booked, so it stops there.
  await press(page, 'Færre pladser')
  await expect(seats(page).getByRole('status')).toHaveText('2')
  await expect(page.getByRole('button', { name: 'Færre pladser' })).toBeDisabled()
  await minute(page).selectOption('45')
  await press(page, 'Gem ændringer')

  await expect(heading(page, 'Mine ture')).toBeVisible()
  await expect(page.getByRole('status')).toHaveText(
    'Din tur er ændret. Passagerer med notifikationer får besked. Ring eller skriv, hvis du vil være sikker.',
  )
  await expect(mine(page)).toContainText('07.45')
  await expect(mine(page)).toContainText('Ingen ledige pladser')
  await expect(mine(page).getByRole('link', { name: `Ring til ${passenger}` })).toBeVisible()
})

test('a new number of seats is nothing to tell the passengers', async ({ page }) => {
  await openMyTrips(page, [madeUpName()])
  await openChange(page)

  await press(page, 'Flere pladser')
  await press(page, 'Gem ændringer')

  await expect(heading(page, 'Mine ture')).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('Din tur er ændret.')
})

test('a booking that arrives while the driver is choosing another day is explained next to the day', async ({ page }) => {
  const driver = await openMyTrips(page)
  await openChange(page)
  await page.getByRole('button', { name: /^Dato/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Onsdag 4. marts' }).click()
  await bookTrip(driver, now)

  await press(page, 'Gem ændringer')

  await expect(page.getByRole('alert')).toContainText('Der er booket en plads')
  await expect(page.getByRole('button', { name: /^Dato/ })).toBeFocused()

  // Back to the first day, with a new time. The new passenger must hear about it.
  await page.getByRole('button', { name: /^Dato/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Tirsdag 3. marts' }).click()
  await hour(page).selectOption('09')
  await press(page, 'Gem ændringer')
  await expect(heading(page, 'Mine ture')).toBeVisible()
  await expect(page.getByRole('status')).toContainText('Passagerer med notifikationer får besked.')
})

test('what the driver has chosen is kept while the list of trips is fetched again', async ({ page }) => {
  const driver = await openMyTrips(page)
  await openChange(page)
  await hour(page).selectOption('10')
  await bookTrip(driver, now)

  const fetched = page.waitForResponse('**/rest/v1/trips_i_drive*')
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await fetched

  await expect(hour(page)).toHaveValue('10')
})

test('a time that has passed is explained next to the time', async ({ page }) => {
  await openMyTrips(page, [], { day: '2026-03-02' })
  await openChange(page)

  await hour(page).selectOption('05')
  await press(page, 'Gem ændringer')

  await expect(page.getByRole('alert')).toHaveText('Tidspunktet er passeret. Vælg et senere.')
  await expect(hour(page)).toBeFocused()
})

test('a trip that has departed can’t be changed', async ({ page }) => {
  await openMyTrips(page, [], { day: '2026-03-02', departure: '06:20' })
  await openChange(page)
  // A later time from now on. The form was already open.
  await page.clock.setFixedTime('2026-03-02T06:20:00+01:00')
  await page.route('**/rest/v1/**', (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-test-clock': '2026-03-02T06:20:00+01:00' } }),
  )

  await press(page, 'Gem ændringer')
  await expect(page.getByRole('alert')).toHaveText('Turen er kørt, så det er for sent.')

  await press(page, 'Tilbage')
  await expect(mine(page)).toContainText('06.20')
  await expect(mine(page).getByRole('link', { name: /^Ændr/ })).toHaveCount(0)
})

test('without a connection nothing is lost, and the driver can try again', async ({ page }) => {
  await openMyTrips(page)
  await openChange(page)
  await hour(page).selectOption('09')
  await page.route('**/rpc/change_trip', (route) => route.abort())

  await press(page, 'Gem ændringer')
  await expect(page.getByRole('alert')).toContainText('Vi kan ikke få forbindelse')
  await expect(hour(page)).toHaveValue('09')

  await page.unroute('**/rpc/change_trip')
  await press(page, 'Gem ændringer')
  await expect(mine(page)).toContainText('09.30')
})

test('an address to a trip that isn’t the driver’s leads to My trips', async ({ page }) => {
  await openMyTrips(page)

  await page.goto('/mine-ture/00000000-0000-4000-8000-000000000000/aendr')

  await expect(heading(page, 'Mine ture')).toBeVisible()
})

test('changing a trip fits on a very small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await openMyTrips(page, [madeUpName()])
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  await expect(mine(page)).toBeVisible()
  expect(await overflow()).toBe(0)

  await openChange(page)
  await expect(place(page)).toBeVisible()
  expect(await overflow()).toBe(0)
})
