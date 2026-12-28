import { expect, test, type Page } from '@playwright/test'
import { madeUpName } from '../made-up-people'
import { expectAccessible } from './accessibility'
import { addressSearch, bookTrip, cancelTrip, postTrips, setClock, signIn, signInNewMember } from './people'

// What a member sees of the rules in docs/misuse.md.

const now = '2026-03-02T06:00:00+01:00'
/** Twenty-five and a half hours from now. */
const tomorrow = { day: '2026-03-03', departure: '07:30' }

const driving = (page: Page) => page.getByRole('region', { name: 'Du kører' }).getByRole('article')
const joined = (page: Page) => page.getByRole('region', { name: 'Du er passager' }).getByRole('article')

async function openMyTrips(page: Page, login: { email: string; password: string }) {
  await page.goto('/log-ind')
  await signIn(page, login)
  await page.getByRole('link', { name: /^Mine ture/ }).click()
}

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)

test.beforeEach(async ({ page }) => {
  await setClock(page, now)
  await page.setViewportSize({ width: 320, height: 568 })
})

test('a passenger sees the numbers from 24 hours before departure, and is told so', async ({ page }) => {
  const driver = madeUpName()
  await postTrips(driver, now, [tomorrow])
  await signInNewMember(page)
  await page.getByRole('article').filter({ hasText: driver }).getByRole('button', { name: 'Book plads' }).click()
  await expect(page.getByRole('dialog')).toContainText('fra 24 timer før afgang også dit telefonnummer')
  await page.getByRole('dialog').getByRole('button', { name: 'Book plads' }).click()

  await expect(joined(page)).toContainText(driver)
  await expect(joined(page)).toContainText('Du kan se telefonnummer og husnummer fra 24 timer før afgang.')
  await expect(joined(page).getByRole('listitem').first()).toHaveText('07.30Møllergade, 5700\u00a0Svendborg')
  await expect(page.getByRole('link', { name: /^(Ring|Send sms) til/ })).toHaveCount(0)
  // The driver gets no notifications, and nobody can call yet.
  await expect(page.getByRole('region', { name: 'Ikke alle får besked med det samme' })).toContainText(
    `${driver} får ikke notifikationer og ser det først i appen.`,
  )
  expect(await fits(page)).toBe(true)
  await expectAccessible(page)

  await page.unroute('**/rest/v1/**')
  await setClock(page, '2026-03-02T07:30:00+01:00')
  await page.reload()
  await expect(joined(page).getByRole('link', { name: `Ring til ${driver}` })).toHaveAttribute('href', 'tel:12345678')
  await expect(joined(page).getByRole('listitem').first()).toContainText('Møllergade 12')
  await expect(joined(page)).not.toContainText('24 timer')
})

test('a driver is told when the numbers come, also after cancelling', async ({ page }) => {
  const [driver, passenger] = [madeUpName(), madeUpName()]
  const login = await postTrips(driver, now, [tomorrow])
  await bookTrip(driver, now, passenger)
  await openMyTrips(page, login)

  await expect(driving(page)).toContainText(passenger)
  await expect(driving(page)).toContainText('Du kan se telefonnumre fra 24 timer før afgang.')
  await expect(driving(page).getByRole('listitem').first()).toContainText('Møllergade 12')
  await expect(page.getByRole('link', { name: /^(Ring|Send sms) til/ })).toHaveCount(0)
  await expectAccessible(page)

  await driving(page).getByRole('button', { name: /^Aflys turen/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Aflys turen' }).click()

  await expect(driving(page)).toContainText('Dem, der ikke får notifikationer, ser det først, når de åbner appen.')
  await expect(driving(page)).toContainText('Du kan se telefonnumre fra 24 timer før afgang.')
  await expect(page.getByRole('link', { name: /^(Ring|Send sms) til/ })).toHaveCount(0)
  await expectAccessible(page)
})

test('misuse can be reported from a trip with others on it', async ({ page }) => {
  const driver = madeUpName()
  const login = await postTrips(driver, now, [tomorrow])
  await openMyTrips(page, login)
  await expect(driving(page)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Rapportér misbrug' })).toHaveCount(0)
  await page.getByRole('link', { name: 'Min profil' }).click()
  await page.getByRole('button', { name: 'Log ud' }).click()

  const passenger = await bookTrip(driver, now)
  await openMyTrips(page, passenger)
  const link = joined(page).getByRole('link', { name: 'Rapportér misbrug' })
  const email = new URL((await link.getAttribute('href'))!)
  expect(email.protocol + email.pathname).toBe('mailto:hej@svendborgturen.dk')
  expect(email.search).not.toContain('+')
  expect(email.searchParams.get('subject')).toBe('Misbrug i Svendborgturen')
  expect(email.searchParams.get('body')).toContain(`Turen: Til Nyborg, tirsdag 3. marts kl. 07.30, chauffør: ${driver}`)

  await cancelTrip(login, now)
  await page.reload()
  await expect(joined(page)).toContainText('Aflyst')
  await expect(link).toBeVisible()
})

test('someone who has booked with 10 drivers sees when they can book with a new one', async ({ page }) => {
  const names = Array.from({ length: 11 }, () => madeUpName())
  await Promise.all(names.map((name, index) => postTrips(name, now, [{ day: `2026-03-${index + 10}`, departure: '07:30' }])))
  const login = await bookTrip(names[0]!, now)
  for (const name of names.slice(1, 10)) await bookTrip(name, now, undefined, { login })
  await page.goto('/log-ind')
  await signIn(page, login)

  await page.getByRole('article').filter({ hasText: names[10]! }).getByRole('button', { name: 'Book plads' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Book plads' }).click()

  await expect(page.getByRole('dialog')).toContainText('Du har booket hos 10 forskellige chauffører på 7 dage')
  await expect(page.getByRole('dialog')).toContainText('Du kan booke hos en ny chauffør igen mandag 9. marts kl. 06.00.')
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Book plads' })).toHaveCount(0)
  expect(await fits(page)).toBe(true)
  await expectAccessible(page)
})

test('a driver who posts a second trip the same way on one day is told to change the first', async ({ page }) => {
  await addressSearch(page)
  await openMyTrips(page, await postTrips(madeUpName(), now, [tomorrow]))
  await page.getByRole('link', { name: 'Tilbyd tur' }).click()
  await page.getByRole('button', { name: /^Dato/ }).click()
  await page.getByRole('button', { name: /^Tirsdag 3\. marts/ }).click()
  await page.getByRole('combobox', { name: 'Time' }).selectOption('16')
  await page.getByRole('combobox', { name: 'Minut' }).selectOption('00')
  await page.getByLabel('Opsamlingssted').fill('Møllergade 12, 5700 Svendborg')
  await page.getByRole('option', { name: 'Møllergade 12, 5700 Svendborg' }).click()
  await page.getByRole('button', { name: 'Slå turen op' }).click()

  await expect(page.getByRole('alert')).toContainText('Du kan slå én tur op om dagen i hver retning.')
  await expectAccessible(page)
})
