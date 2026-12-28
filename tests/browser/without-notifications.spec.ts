import { expect, test, type Page } from '@playwright/test'
import { madeUpName } from '../made-up-people'
import { expectAccessible } from './accessibility'
import {
  addressSearch,
  bookTrip,
  cancelTrip,
  moveTrip,
  nextMorning,
  phoneThatAnswers,
  postTrips,
  setClock,
  signIn,
  signInNewMember,
} from './people'

const now = '2026-03-02T06:00:00+01:00'
const tomorrow = { day: '2026-03-03', departure: '07:30' }

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name })
const myTripsTab = (page: Page) => page.getByRole('navigation').getByRole('link', { name: /^Mine ture/ })
const news = (page: Page) => page.getByRole('region', { name: 'Nyt om dine ture' })
const toCall = (page: Page) => page.getByRole('region', { name: 'Ring eller skriv selv' })
const driving = (page: Page) => page.getByRole('region', { name: 'Du kører' }).getByRole('article')
const joined = (page: Page) => page.getByRole('region', { name: 'Du er passager' }).getByRole('article')
const risk = (page: Page) => page.getByText('Du kan overse en aflysning')

async function open(page: Page, login: { email: string; password: string }) {
  await page.goto('/log-ind')
  await signIn(page, login)
  await expect(heading(page, 'Find ture')).toBeVisible()
}

/** A trip that has not been seen by anyone in the app yet. Returns everyone on it. */
async function sharedTrip() {
  const [driverName, passengerName] = [madeUpName(), madeUpName()]
  const driver = await postTrips(driverName, now, [tomorrow])
  const passenger = await bookTrip(driverName, now, passengerName)
  return { driverName, passengerName, driver, passenger }
}

test.beforeEach(async ({ page }) => {
  await setClock(page, now)
  await addressSearch(page)
})

test.describe('the risk', () => {
  test('is explained in My trips, with the way to turn notifications on', async ({ page }) => {
    await phoneThatAnswers(page, 'granted')
    await open(page, (await sharedTrip()).passenger)
    await myTripsTab(page).click()

    await expect(risk(page)).toBeVisible()
    await expect(page.getByText('Du skal selv tjekke Mine ture, før du tager af sted.')).toBeVisible()
    await expectAccessible(page)

    await page.getByRole('link', { name: 'Slå notifikationer til' }).click()
    await expect(risk(page)).toBeVisible()
    await page.getByRole('button', { name: 'Slå notifikationer til' }).click()
    await expect(page.getByText('Slået til på denne telefon', { exact: true })).toBeVisible()
    await expect(risk(page)).toHaveCount(0)

    await page.getByRole('button', { name: 'Tilbage' }).click()
    await expect(heading(page, 'Mine ture')).toBeVisible()
    await expect(joined(page)).toBeVisible()
    await expect(risk(page)).toHaveCount(0)
  })

  test('is not mentioned in My trips while there are none', async ({ page }) => {
    await signInNewMember(page)
    const asked = page.waitForResponse('**/rest/v1/my_notifications*')
    await myTripsTab(page).click()
    await asked

    await expect(page.getByText('Du har ikke booket en plads.')).toBeVisible()
    await expect(risk(page)).toHaveCount(0)

    await page.getByRole('link', { name: 'Min profil' }).click()
    await expect(risk(page)).toBeVisible()
    await expectAccessible(page)
  })
})

test.describe('what a member has missed', () => {
  test('is there when they open the app, and My trips is marked until they have looked', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    const { driverName, driver, passenger } = await sharedTrip()
    await cancelTrip(driver, now, 'Jeg er blevet syg.')

    await open(page, passenger)

    await expect(news(page).getByRole('listitem')).toHaveCount(1)
    await expect(news(page)).toContainText('Din tur til Nyborg er aflyst')
    await expect(news(page)).toContainText('Tirsdag 3. marts kl. 07.30')
    await expect(news(page)).toContainText('Besked: Jeg er blevet syg.')
    await expect(news(page)).toContainText(`Chauffør: ${driverName}`)
    await expect(myTripsTab(page)).toHaveAccessibleName('Mine ture 1 nyhed')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    await expectAccessible(page)

    // Finding trips is not the same as having looked.
    await page.reload()
    await expect(myTripsTab(page)).toHaveAccessibleName('Mine ture 1 nyhed')

    await myTripsTab(page).click()
    await expect(news(page)).toContainText('Din tur til Nyborg er aflyst')
    await expect(myTripsTab(page)).toHaveAccessibleName('Mine ture')
    await expectAccessible(page)

    await page.getByRole('link', { name: 'Find ture' }).click()
    await expect(heading(page, 'Find ture')).toBeVisible()
    await expect(news(page)).toHaveCount(0)
    await page.reload()
    await expect(page.getByRole('main')).toHaveAttribute('aria-busy', 'false')
    await expect(news(page)).toHaveCount(0)
    await expect(myTripsTab(page)).toHaveAccessibleName('Mine ture')
  })

  test('is marked again when something new happens', async ({ page }) => {
    const { driverName, passengerName, driver } = await sharedTrip()
    await open(page, driver)
    await expect(news(page)).toContainText(`${passengerName} har booket en plads`)
    await myTripsTab(page).click()
    await expect(myTripsTab(page)).toHaveAccessibleName('Mine ture')
    await page.getByRole('link', { name: 'Find ture' }).click()

    const second = madeUpName()
    await bookTrip(driverName, now, second)
    await bookTrip(driverName, now)
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))

    await expect(myTripsTab(page)).toHaveAccessibleName('Mine ture 2 nyheder')
    await expect(news(page)).toContainText(`${second} har booket en plads`)
    await expect(news(page)).not.toContainText(passengerName)
  })

  test('shows the new time of a trip that was changed', async ({ page }) => {
    const { driver, passenger } = await sharedTrip()
    await moveTrip(driver, now, '07:45')

    await open(page, passenger)

    await expect(news(page)).toContainText('Din tur til Nyborg er ændret')
    await expect(news(page)).toContainText('Tirsdag 3. marts kl. 07.45, ankomst ca. 08.25')
  })

  test('is each member’s own, when two people use the same phone', async ({ page }) => {
    const { driver, passenger, passengerName } = await sharedTrip()
    await moveTrip(driver, now, '07:45')
    await open(page, passenger)
    await myTripsTab(page).click()
    await expect(myTripsTab(page)).toHaveAccessibleName('Mine ture')
    await page.getByRole('link', { name: 'Min profil' }).click()
    await page.getByRole('button', { name: 'Log ud' }).click()
    await page.getByRole('link', { name: 'Log ind' }).click()

    await signIn(page, driver)

    await expect(news(page)).toContainText(`${passengerName} har booket en plads`)
    await expect(myTripsTab(page)).toHaveAccessibleName('Mine ture 1 nyhed')
  })
})

test.describe('who to call', () => {
  /** Opens My trips as the driver of a trip with one passenger who gets notifications and one who doesn't. */
  async function openAsDriver(page: Page) {
    const [driverName, reached, notReached] = [madeUpName(), madeUpName(), madeUpName()]
    const driver = await postTrips(driverName, now, [nextMorning])
    await bookTrip(driverName, now, reached, { hasPhone: true })
    await bookTrip(driverName, now, notReached)
    await open(page, driver)
    await myTripsTab(page).click()
    return { reached, notReached }
  }

  test('a driver who changes a trip sees the passengers without notifications', async ({ page }) => {
    const { reached, notReached } = await openAsDriver(page)
    await expect(driving(page).getByRole('listitem').filter({ hasText: notReached })).toContainText('Får ikke notifikationer')
    await expect(driving(page).getByRole('listitem').filter({ hasText: reached })).not.toContainText('Får ikke')
    await expect(toCall(page)).toHaveCount(0)

    await driving(page).getByRole('link', { name: /^Ændr/ }).click()
    await page.getByRole('combobox', { name: 'Minut' }).selectOption('45')
    await page.getByRole('button', { name: 'Gem ændringer' }).click()

    await expect(heading(page, 'Mine ture')).toBeVisible()
    await expect(page.getByRole('status')).toHaveText('Din tur er ændret. Passagerer med notifikationer får besked.')
    await expect(toCall(page)).toContainText(notReached)
    await expect(toCall(page)).not.toContainText(reached)
    await expect(toCall(page).getByRole('link', { name: `Ring til ${notReached}` })).toHaveAttribute('href', 'tel:12345678')
    await expect(toCall(page).getByRole('link', { name: `Send sms til ${notReached}` })).toBeVisible()
    await expectAccessible(page)

    await page.getByRole('link', { name: 'Find ture' }).click()
    await myTripsTab(page).click()
    await expect(driving(page)).toBeVisible()
    await expect(toCall(page)).toHaveCount(0)
  })

  test('a driver who cancels sees the same', async ({ page }) => {
    const { reached, notReached } = await openAsDriver(page)

    await driving(page).getByRole('button', { name: /^Aflys turen/ }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Aflys turen' }).click()

    await expect(page.getByRole('status')).toHaveText('Din tur er aflyst.')
    await expect(toCall(page).getByRole('link', { name: `Ring til ${notReached}` })).toBeVisible()
    await expect(toCall(page)).not.toContainText(reached)
    await expect(driving(page)).toContainText('Ring eller skriv selv til dem, der ikke får notifikationer.')
    await expectAccessible(page)
  })

  test('nobody is shown when every passenger gets notifications', async ({ page }) => {
    const driverName = madeUpName()
    const driver = await postTrips(driverName, now, [nextMorning])
    await bookTrip(driverName, now, undefined, { hasPhone: true })
    await open(page, driver)
    await myTripsTab(page).click()

    await driving(page).getByRole('button', { name: /^Aflys turen/ }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Aflys turen' }).click()

    await expect(driving(page)).toContainText('Aflyst')
    await expect(driving(page)).toContainText('Dine passagerer får besked.')
    await expect(toCall(page)).toHaveCount(0)
  })

  test('a passenger who books and then leaves sees the driver, until they go on', async ({ page }) => {
    const driver = madeUpName()
    await postTrips(driver, now, [nextMorning])
    await signInNewMember(page)
    await page.getByRole('article').filter({ hasText: driver }).getByRole('button', { name: 'Book plads' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Book plads' }).click()
    await expect(page.getByRole('status')).toHaveText('Du har fået en plads.')
    await expect(toCall(page).getByRole('link', { name: `Ring til ${driver}` })).toBeVisible()

    await joined(page).getByRole('button', { name: 'Afmeld min plads' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Afmeld plads' }).click()

    await expect(page.getByRole('status')).toHaveText('Du er afmeldt turen.')
    await expect(joined(page)).toHaveCount(0)
    await expect(toCall(page).getByRole('link', { name: `Ring til ${driver}` })).toHaveAttribute('href', 'tel:12345678')
    await expect(toCall(page).getByRole('link', { name: `Send sms til ${driver}` })).toBeVisible()
    await expectAccessible(page)

    // They are not on the trip any more, so the number is not kept.
    await page.reload()
    await expect(page.getByText('Du har ikke booket en plads.')).toBeVisible()
    await expect(toCall(page)).toHaveCount(0)
  })
})
