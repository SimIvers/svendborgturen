import { expect, test, type Page } from '@playwright/test'
import { madeUpName } from '../made-up-people'
import { bookTrip, cancelTrip, moveTrip, postTrips, setClock, signIn, signInNewMember } from './people'

const now = '2026-03-02T06:00:00+01:00'
/** How long someone may look at a screen that is out of date, with a little extra for a slow computer. */
const soon = { timeout: 13_000 }

const card = (page: Page, text: string) => page.getByRole('article').filter({ hasText: text })
const myTrips = (page: Page) => page.getByRole('link', { name: 'Mine ture' })
const region = (page: Page, name: string) => page.getByRole('region', { name }).getByRole('article')

test.beforeEach(({ page }) => setClock(page, now))

test('a booking shows up by itself, for the driver and for someone looking for a trip', async ({ page, browser }) => {
  test.setTimeout(40_000)
  const [driver, passenger] = [madeUpName(), madeUpName()]
  const login = await postTrips(driver, now, [{ day: '2026-03-03', departure: '07:30', seats: 1 }])
  const looking = await (await browser.newContext()).newPage()
  await setClock(looking, now)
  await signInNewMember(looking)
  await expect(card(looking, driver)).toContainText('1 ledig plads')
  await page.goto('/log-ind')
  await signIn(page, login)
  await myTrips(page).click()
  await expect(region(page, 'Du kører')).toContainText('1 ledig plads')

  await bookTrip(driver, now, passenger)

  await Promise.all([
    expect(region(page, 'Du kører')).toContainText(passenger, soon),
    expect(card(looking, driver)).toContainText('Ingen ledige pladser', soon),
  ])
})

test('a passenger sees by themselves that a trip was changed and cancelled', async ({ page }) => {
  test.setTimeout(50_000)
  const driver = madeUpName()
  const driverLogin = await postTrips(driver, now, [{ day: '2026-03-03', departure: '07:30' }])
  const login = await bookTrip(driver, now)
  await page.goto('/log-ind')
  await signIn(page, login)
  await myTrips(page).click()
  const trip = region(page, 'Du er passager')
  await expect(trip).toContainText('07.30')

  await moveTrip(driverLogin, now, '07:45')
  await expect(trip).toContainText('07.45', soon)

  await cancelTrip(driverLogin, now)
  await expect(trip).toContainText('Aflyst', soon)
})

test('an update leaves an open question and what was written in it alone', async ({ page }) => {
  test.setTimeout(40_000)
  const [driver, passenger] = [madeUpName(), madeUpName()]
  const login = await postTrips(driver, now, [{ day: '2026-03-03', departure: '07:30' }])
  await bookTrip(driver, now)
  await page.goto('/log-ind')
  await signIn(page, login)
  await myTrips(page).click()
  await region(page, 'Du kører').getByRole('button', { name: /^Aflys/ }).click()
  const message = page.getByRole('dialog').getByRole('textbox')
  await message.fill('Bilen er i stykker')

  await bookTrip(driver, now, passenger)

  await expect(page.locator('article', { hasText: passenger })).toHaveCount(1, soon)
  await expect(message).toHaveValue('Bilen er i stykker')
  await expect(message).toBeFocused()
})

test('an old answer that arrives late doesn’t bring back a trip the member has left', async ({ page }) => {
  const driver = madeUpName()
  await postTrips(driver, now, [{ day: '2026-03-03', departure: '07:30' }])
  const login = await bookTrip(driver, now)
  await page.goto('/log-ind')
  await signIn(page, login)
  await myTrips(page).click()
  const trip = region(page, 'Du er passager')
  await expect(trip).toHaveCount(1)

  // The next update gets its answer from the database before the member leaves, but the phone gets it afterwards.
  let deliver = () => {}
  const arrivesLate = new Promise<void>((resolve) => (deliver = resolve))
  let answered = () => {}
  const isAnswered = new Promise<void>((resolve) => (answered = resolve))
  await page.route(
    '**/rest/v1/trips_i_joined*',
    async (route) => {
      const response = await route.fetch({ headers: { ...route.request().headers(), 'x-test-clock': now } })
      answered()
      await arrivesLate
      await route.fulfill({ response })
    },
    { times: 1 },
  )
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await isAnswered
  await trip.getByRole('button', { name: 'Afmeld min plads' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Afmeld plads' }).click()
  await expect(trip).toHaveCount(0)

  const late = page.waitForResponse('**/rest/v1/trips_i_joined*')
  deliver()
  await (await late).finished()
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 300)))
  await expect(trip).toHaveCount(0)
})
