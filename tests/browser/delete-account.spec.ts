import { expect, test, type Page } from '@playwright/test'
import { connect, madeUpName } from '../made-up-people'
import { expectAccessible } from './accessibility'
import { bookTrip, database, postTrips, setClock, signIn, signInNewMember } from './people'

const now = '2026-03-02T06:00:00+01:00'

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name })
const main = (page: Page) => page.getByRole('main')
const toCall = (page: Page) => page.getByRole('region', { name: 'Ring eller skriv først' })
const deleteButton = (page: Page) => page.getByRole('button', { name: 'Slet min konto' })

type Login = Awaited<ReturnType<typeof signInNewMember>>

async function openAs(page: Page, login: Login) {
  await page.goto('/log-ind')
  await signIn(page, login)
  await openDeleting(page)
}

async function openDeleting(page: Page) {
  await page.getByRole('link', { name: 'Min profil' }).click()
  await page.getByRole('link', { name: 'Slet min konto' }).click()
  await expect(heading(page, 'Slet din konto?')).toBeFocused()
}

/** Whether someone can still sign in. */
async function hasAccount(login: Login) {
  const { error } = await connect(database(), database().publicKey).auth.signInWithPassword(login)
  return !error
}

test.beforeEach(async ({ page }) => {
  await setClock(page, now)
})

test('a member is told what happens, and can keep the account', async ({ page }) => {
  const login = await signInNewMember(page)
  await openDeleting(page)

  await expect(main(page)).toContainText('Vi sletter dit navn, telefonnummer, adresse og e-mail med det samme')
  await expect(main(page)).toContainText('Du kan ikke fortryde')
  // Nothing about trips for someone who has none.
  await expect(main(page)).not.toContainText('kommende')
  await expect(toCall(page)).toHaveCount(0)
  await expectAccessible(page)

  await page.getByRole('link', { name: 'Behold min konto' }).click()
  await expect(heading(page, 'Min profil')).toBeVisible()
  expect(await hasAccount(login)).toBe(true)
})

test('a member deletes the account, is signed out, and can sign up again', async ({ page }) => {
  const login = await signInNewMember(page)
  await openDeleting(page)

  await deleteButton(page).click()

  await expect(page.getByRole('status')).toHaveText('Din konto er slettet.')
  await expect(page.getByRole('link', { name: 'Opret profil' })).toBeVisible()
  await expect(page).toHaveURL('/')
  await expectAccessible(page)
  expect(await hasAccount(login)).toBe(false)

  await page.getByRole('link', { name: 'Opret profil' }).click()
  await page.getByLabel('E-mail').fill(login.email)
  await page.getByRole('button', { name: 'Send kode' }).click()
  await expect(heading(page, 'Skriv koden')).toBeVisible()
})

test('a driver sees which trips are cancelled, and who won’t hear about it', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const [name, reached, notReached] = [madeUpName(), madeUpName(), madeUpName()]
  const login = await postTrips(name, now, [
    { day: '2026-03-03', departure: '07:30' },
    { day: '2026-03-04', departure: '07:30' },
  ])
  await bookTrip(name, now, reached, { hasPhone: true })
  await bookTrip(name, now, notReached)

  await openAs(page, login)

  await expect(main(page)).toContainText('2 kommende ture, som du kører, bliver aflyst.')
  await expect(main(page)).not.toContainText('Din plads')
  await expect(toCall(page).getByRole('link', { name: `Ring til ${notReached}` })).toHaveAttribute('href', 'tel:12345678')
  await expect(toCall(page).getByRole('link', { name: `Send sms til ${notReached}` })).toBeVisible()
  await expect(toCall(page)).not.toContainText(reached)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  await expectAccessible(page)
})

test('close to departure, everyone on the trip is there to call', async ({ page }) => {
  const [name, reached] = [madeUpName(), madeUpName()]
  const login = await postTrips(name, now, [{ day: '2026-03-02', departure: '06:30' }])
  await bookTrip(name, now, reached, { hasPhone: true })

  await openAs(page, login)

  await expect(toCall(page).getByRole('link', { name: `Ring til ${reached}` })).toBeVisible()
})

test('a passenger sees that the seat is given up, and the driver to call', async ({ page }) => {
  const driver = madeUpName()
  await postTrips(driver, now, [{ day: '2026-03-03', departure: '07:30' }])

  await openAs(page, await bookTrip(driver, now))

  await expect(main(page)).toContainText('Din plads på 1 kommende tur bliver ledig.')
  await expect(main(page)).not.toContainText('som du kører')
  await expect(toCall(page).getByRole('link', { name: `Ring til ${driver}` })).toBeVisible()
})

test('a trip that has departed is not mentioned', async ({ page }) => {
  const login = await postTrips(madeUpName(), '2026-03-02T05:00:00+01:00', [{ day: '2026-03-02', departure: '06:00' }])

  await openAs(page, login)

  await expect(deleteButton(page)).toBeVisible()
  await expect(main(page)).not.toContainText('kommende')
})

test('the others on a trip see what happened, but not who it was', async ({ page }) => {
  const trip = { day: '2026-03-03', departure: '07:30' }
  const [driverName, passengerName] = [madeUpName(), madeUpName()]
  const driver = await postTrips(driverName, now, [trip])
  const me = await bookTrip(driverName, now)
  const passenger = await bookTrip(driverName, now, passengerName)
  const remove = async (login: Login) => {
    const member = connect(database(), database().publicKey, { global: { headers: { 'x-test-clock': now } } })
    await member.auth.signInWithPassword(login)
    const { error } = await member.rpc('delete_my_account')
    expect(error).toBeNull()
  }
  const news = page.getByRole('region', { name: 'Nyt om dine ture' })

  await remove(passenger)
  await page.goto('/log-ind')
  await signIn(page, driver)
  await expect(news).toContainText('En passager har afmeldt sig')
  await expect(news).not.toContainText(passengerName)
  await page.getByRole('link', { name: 'Min profil' }).click()
  await page.getByRole('button', { name: 'Log ud' }).click()

  await remove(driver)
  await page.getByRole('link', { name: 'Log ind' }).click()
  await signIn(page, me)
  await expect(news).toContainText('Din tur til Nyborg er aflyst')
  await expect(news).not.toContainText('Chauffør')
  await page.getByRole('link', { name: /^Mine ture/ }).click()
  const card = page.getByRole('region', { name: 'Du er passager' }).getByRole('article')
  await expect(card).toContainText('Aflyst')
  await expect(card.getByRole('listitem').first()).toHaveText('07.30Møllergade, 5700\u00a0Svendborg')
  await expect(card.getByRole('link')).toHaveCount(0)
  await expectAccessible(page)
})

test('without a connection nothing is deleted, and the member can try again', async ({ page }) => {
  const login = await signInNewMember(page)
  await openDeleting(page)
  await page.route('**/rpc/delete_my_account', (route) => route.abort())

  await deleteButton(page).click()

  await expect(page.getByRole('alert')).toHaveText('Vi kan ikke få forbindelse. Tjek dit internet, og prøv igen.')
  expect(await hasAccount(login)).toBe(true)

  await page.unroute('**/rpc/delete_my_account')
  await deleteButton(page).click()
  await expect(page.getByRole('status')).toHaveText('Din konto er slettet.')
})

test('another phone is signed out the next time the app is opened there', async ({ page }) => {
  const login = await signInNewMember(page)
  const elsewhere = connect(database(), database().publicKey)
  await elsewhere.auth.signInWithPassword(login)
  const { error } = await elsewhere.rpc('delete_my_account')
  expect(error).toBeNull()

  await page.reload()

  await expect(page.getByRole('link', { name: 'Opret profil' })).toBeVisible()
  expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.includes('auth-token')))).toEqual([])
})
