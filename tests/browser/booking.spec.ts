import { expect, test, type Page } from '@playwright/test'
import { madeUpName } from '../made-up-people'
import { expectAccessible } from './accessibility'
import { bookTrip, moveTrip, postTrips, setClock, signIn, signInNewMember } from './people'

const now = '2026-03-02T06:00:00+01:00'

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name })
const card = (page: Page, text: string) => page.getByRole('article').filter({ hasText: text })
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Book en plads?' })
const askToBook = (page: Page, driver: string) =>
  card(page, driver).getByRole('button', { name: 'Book plads' }).click()
const confirm = (page: Page) => sheet(page).getByRole('button', { name: 'Book plads' }).click()

test.beforeEach(({ page }) => setClock(page, now))

test('a member books a seat, and then sees how to reach the driver and where to meet', async ({ page }) => {
  const [driver, other] = [madeUpName(), madeUpName()]
  await postTrips(driver, now, [{ day: '2026-03-03', departure: '07:30' }])
  await bookTrip(driver, now, other)
  await signInNewMember(page)
  await expect(card(page, driver)).toContainText('2 ledige pladser')

  await askToBook(page, driver)
  await expect(sheet(page)).toContainText('Tirsdag 3. marts (i morgen)')
  await expect(sheet(page)).toContainText(driver)
  await expect(sheet(page)).toContainText('Chaufføren får besked med det samme, hvis notifikationer er slået til.')
  await expectAccessible(page)
  await confirm(page)

  await expect(heading(page, 'Mine ture')).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('Du har fået en plads.')
  const trip = page.getByRole('region', { name: 'Du er passager' }).getByRole('article')
  await expect(trip).toContainText('Tirsdag 3. marts (i morgen)')
  await expect(trip.getByRole('listitem')).toHaveText(['07.30Møllergade 12, 5700 Svendborg', 'ca. 08.10Nyborg Station'])
  await expect(trip).toContainText(driver)
  await expect(trip).toContainText('12 34 56 78')
  await expect(trip.getByRole('link', { name: `Ring til ${driver}` })).toHaveAttribute('href', 'tel:12345678')
  await expect(trip.getByRole('link', { name: `Send sms til ${driver}` })).toHaveAttribute('href', 'sms:12345678')
  await expect(trip).not.toContainText('@')
  await expect(trip.getByRole('link', { name: 'Vis Møllergade 12, 5700 Svendborg på Google Maps' })).toBeVisible()
  await expect(trip).toContainText(`Også med: ${other}`)
  await expect(page.getByRole('region', { name: 'Du kører' }).getByRole('article')).toHaveCount(0)
  await expectAccessible(page)

  await page.getByRole('link', { name: 'Find ture' }).click()
  await expect(card(page, driver)).toContainText('1 ledig plads')
  await expect(card(page, driver).getByRole('button')).toHaveCount(0)
  await card(page, driver).getByRole('link', { name: 'Du er med' }).click()
  await expect(heading(page, 'Mine ture')).toBeVisible()
})

test('the driver sees who has booked and how to reach them', async ({ page }) => {
  const [driver, first, second] = [madeUpName(), madeUpName(), madeUpName()]
  const login = await postTrips(driver, now, [{ day: '2026-03-03', departure: '07:30', seats: 2 }])
  await bookTrip(driver, now, first)
  await bookTrip(driver, now, second)
  await page.goto('/log-ind')
  await signIn(page, login)
  await expect(card(page, driver)).toContainText('Ingen ledige pladser')
  await card(page, driver).getByRole('link', { name: 'Din tur' }).click()

  const trip = page.getByRole('region', { name: 'Du kører' }).getByRole('article')
  await expect(trip).toContainText('Ingen ledige pladser')
  const passengers = trip.getByRole('list', { name: 'Passagerer' }).getByRole('listitem')
  await expect(passengers).toHaveCount(2)
  const passenger = passengers.filter({ hasText: first })
  await expect(passenger).toContainText('12 34 56 78')
  await expect(passenger.getByRole('link', { name: `Ring til ${first}` })).toHaveAttribute('href', 'tel:12345678')
  await expect(passenger.getByRole('link', { name: `Send sms til ${first}` })).toHaveAttribute('href', 'sms:12345678')
  await expect(passenger).not.toContainText('@')
  await expect(page.getByText('Du har ikke booket en plads.')).toBeVisible()
  await expectAccessible(page)
})

test('a full trip says so and can’t be booked', async ({ page }) => {
  const driver = madeUpName()
  await postTrips(driver, now, [{ day: '2026-03-03', departure: '07:30', seats: 1 }])
  await bookTrip(driver, now)
  await signInNewMember(page)

  await expect(card(page, driver).getByText('Fuldt', { exact: true })).toBeVisible()
  await expect(card(page, driver)).toContainText('Ingen ledige pladser')
  await expect(card(page, driver).getByRole('button')).toHaveCount(0)
  // It is the first thing people see and hear, before the time and place of a trip they can't join.
  await expect(card(page, driver)).toHaveText(/^Ingen ledige pladserFuldt07\.30/)
  await expectAccessible(page)
})

test('a member who is a moment too late for the last seat is told so', async ({ page }) => {
  const driver = madeUpName()
  await postTrips(driver, now, [{ day: '2026-03-03', departure: '07:30', seats: 1 }])
  await signInNewMember(page)
  await askToBook(page, driver)
  await bookTrip(driver, now)

  await confirm(page)

  await expect(sheet(page).getByRole('alert')).toHaveText('En anden har lige taget den sidste plads. Find en anden tur.')
  await expect(sheet(page).getByRole('button', { name: 'Book plads' })).toHaveCount(0)
  await expectAccessible(page)
  await sheet(page).getByRole('button', { name: 'Luk' }).click()
  await expect(sheet(page)).toHaveCount(0)
  await expect(card(page, driver).getByText('Fuldt', { exact: true })).toBeVisible()
})

test('a member sees the new time before booking a trip that the driver has just changed', async ({ page }) => {
  const driver = madeUpName()
  const login = await postTrips(driver, now, [{ day: '2026-03-03', departure: '07:30' }])
  await signInNewMember(page)
  await askToBook(page, driver)
  await moveTrip(login, now, '07:45')

  await confirm(page)

  await expect(sheet(page).getByRole('alert')).toHaveText(
    'Chaufføren har lige ændret turen. Tjek tid og sted, før du booker.',
  )
  await expect(sheet(page).getByRole('listitem')).toHaveText(['07.45Møllergade, 5700 Svendborg', 'ca. 08.25Nyborg Station'])
  await expectAccessible(page)

  await confirm(page)
  await expect(page.getByRole('status')).toHaveText('Du har fået en plads.')
  await expect(card(page, driver)).toContainText('07.45')
})

test('a trip that is changed to leave soon also asks for the promise to contact the driver', async ({ page }) => {
  const driver = madeUpName()
  const login = await postTrips(driver, now, [{ day: '2026-03-02', departure: '07:30' }])
  await signInNewMember(page)
  await askToBook(page, driver)
  await moveTrip(login, now, '06:20')

  await confirm(page)

  await expect(sheet(page).getByRole('alert')).toHaveCount(2)
  await sheet(page).getByRole('button', { name: 'Book, jeg kontakter chaufføren' }).click()
  await expect(page.getByRole('status')).toHaveText('Du har fået en plads. Ring eller skriv til chaufføren nu.')
})

test('without a connection to fetch a changed trip, the member can try again', async ({ page }) => {
  const driver = madeUpName()
  const login = await postTrips(driver, now, [{ day: '2026-03-03', departure: '07:30' }])
  await signInNewMember(page)
  await askToBook(page, driver)
  await moveTrip(login, now, '07:45')
  await page.route('**/rest/v1/upcoming_trips*', (route) => route.abort())

  await confirm(page)
  await expect(sheet(page).getByRole('alert')).toContainText('Vi kan ikke få forbindelse')

  await page.unroute('**/rest/v1/upcoming_trips*')
  await confirm(page)
  await expect(sheet(page).getByRole('alert')).toContainText('Chaufføren har lige ændret turen')
  await expect(sheet(page)).toContainText('07.45')
})

test('within 30 minutes of departure, the member promises to contact the driver', async ({ page }) => {
  const driver = madeUpName()
  await postTrips(driver, now, [{ day: '2026-03-02', departure: '06:30' }])
  await signInNewMember(page)

  await askToBook(page, driver)
  await expect(sheet(page).getByRole('alert')).toContainText('ringe eller skrive til chaufføren')
  await expect(sheet(page).getByRole('button', { name: 'Book plads', exact: true })).toHaveCount(0)
  await expectAccessible(page)
  await sheet(page).getByRole('button', { name: 'Book, jeg kontakter chaufføren' }).click()

  await expect(page.getByRole('status')).toHaveText('Du har fået en plads. Ring eller skriv til chaufføren nu.')
  await expect(card(page, driver).getByRole('link', { name: `Ring til ${driver}` })).toBeVisible()
})

test('a question left open until 30 minutes before departure asks for the promise first', async ({ page }) => {
  const driver = madeUpName()
  await postTrips(driver, now, [{ day: '2026-03-02', departure: '06:31' }])
  await signInNewMember(page)
  await askToBook(page, driver)
  // Only the database's clock moves on, like when the phone's clock is slow.
  await page.route('**/rest/v1/**', (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-test-clock': '2026-03-02T06:01:00+01:00' } }),
  )

  await confirm(page)
  await sheet(page).getByRole('button', { name: 'Book, jeg kontakter chaufføren' }).click()

  await expect(heading(page, 'Mine ture')).toBeVisible()
})

test('without a connection the member is told, and can try again or change their mind', async ({ page }) => {
  const driver = madeUpName()
  await postTrips(driver, now, [{ day: '2026-03-03', departure: '07:30' }])
  await signInNewMember(page)
  await askToBook(page, driver)
  await page.route('**/rpc/book_seat', (route) => route.abort())

  await confirm(page)
  await expect(sheet(page).getByRole('alert')).toContainText('Vi kan ikke få forbindelse')
  await sheet(page).getByRole('button', { name: 'Fortryd' }).click()
  await expect(sheet(page)).toHaveCount(0)
  await expect(card(page, driver).getByRole('button', { name: 'Book plads' })).toBeFocused()

  await page.unroute('**/rpc/book_seat')
  await askToBook(page, driver)
  await confirm(page)
  await expect(heading(page, 'Mine ture')).toBeVisible()
})

test('booking fits on a very small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const driver = madeUpName()
  await postTrips(driver, now, [{ day: '2026-03-02', departure: '06:20' }])
  await bookTrip(driver, now, madeUpName())
  await signInNewMember(page)
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)

  await askToBook(page, driver)
  expect(await sheet(page).evaluate((dialog) => dialog.scrollWidth - dialog.clientWidth)).toBe(0)
  expect(await overflow()).toBe(0)
  await sheet(page).getByRole('button', { name: 'Book, jeg kontakter chaufføren' }).click()
  await expect(card(page, driver).getByRole('link', { name: `Ring til ${driver}` })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Ring eller skriv selv' })).toBeVisible()
  expect(await overflow()).toBe(0)
})

test('a booking that is on its way can’t be cancelled by closing the question', async ({ page }) => {
  const driver = madeUpName()
  await postTrips(driver, now, [{ day: '2026-03-03', departure: '07:30' }])
  await signInNewMember(page)
  await askToBook(page, driver)
  let send = () => {}
  const held = new Promise<void>((resolve) => (send = resolve))
  await page.route('**/rpc/book_seat', async (route) => {
    await held
    await route.fallback()
  })

  await confirm(page)
  await expect(sheet(page).getByRole('button', { name: 'Fortryd' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await page.mouse.click(10, 10)
  await expect(sheet(page)).toBeVisible()

  send()
  await expect(heading(page, 'Mine ture')).toBeVisible()
})

test('a member whose answer got lost is told about the seat when they try again', async ({ page }) => {
  const driver = madeUpName()
  await postTrips(driver, now, [{ day: '2026-03-02', departure: '06:20' }])
  await signInNewMember(page)
  await askToBook(page, driver)
  const book = sheet(page).getByRole('button', { name: 'Book, jeg kontakter chaufføren' })
  await page.route('**/rpc/book_seat', async (route) => {
    const headers = { ...route.request().headers(), 'x-test-clock': now }
    await route.fetch({ headers })
    await route.abort()
  })
  await book.click()
  await expect(sheet(page).getByRole('alert')).toContainText('Vi kan ikke få forbindelse')
  await page.unroute('**/rpc/book_seat')

  await book.click()

  await expect(page.getByRole('status')).toHaveText('Du har fået en plads. Ring eller skriv til chaufføren nu.')
})

test('My trips shows the trips it could fetch when the others are missing', async ({ page }) => {
  const [driver, passenger] = [madeUpName(), madeUpName()]
  const login = await postTrips(driver, now, [{ day: '2026-03-03', departure: '07:30' }])
  await bookTrip(driver, now, passenger)
  await page.goto('/log-ind')
  await signIn(page, login)
  await expect(heading(page, 'Find ture')).toBeVisible()
  await page.route('**/rest/v1/trips_i_joined*', (route) => route.abort())

  await page.getByRole('link', { name: 'Mine ture' }).click()

  await expect(page.getByRole('alert')).toContainText('Vi kan ikke få forbindelse')
  await expect(page.getByRole('link', { name: `Ring til ${passenger}` })).toBeVisible()
  await expect(page.getByText('Du har ikke booket en plads.')).toHaveCount(0)
})
