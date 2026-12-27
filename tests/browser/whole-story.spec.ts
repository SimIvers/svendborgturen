import { devices, expect, test, type Browser, type Page } from '@playwright/test'
import { madeUpEmail } from '../emails'
import { madeUpName } from '../made-up-people'
import { makePhone, type Phone } from '../push'
import { addressSearch, codeFor, leakedPasswords, phoneThatAnswers, setClock } from './people'
import { runProgram } from './program'

// The other tests check one thing each, and take a shortcut to get there. This one takes no shortcuts: an Android and
// an iPhone do everything through the screens, and the real program sends the notifications between them. It finds
// parts that work alone but not together. Look for details in the other tests, and keep this one to the main road.

const now = '2026-03-02T06:00:00+01:00'

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name })
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
const tab = (page: Page, name: string) => page.getByRole('navigation').getByRole('link', { name }).click()
const card = (page: Page, text: string) => page.getByRole('article').filter({ hasText: text })

/** Someone with a new phone signs up, and says yes to notifications. */
async function newMember(browser: Browser, phone: Phone) {
  const isAndroid = browser.browserType().name() === 'chromium'
  const page = await (await browser.newContext(isAndroid ? devices['Pixel 7'] : {})).newPage()
  const [name, email] = [madeUpName(), madeUpEmail()]
  await setClock(page, now)
  // Playwright can't change Safari's requests once the app has a background program, but this still works.
  await page.setExtraHTTPHeaders({ 'x-test-clock': now })
  await addressSearch(page)
  await leakedPasswords(page)
  await phoneThatAnswers(page, 'granted', phone.connection)

  await page.goto('/')
  await page.getByRole('link', { name: 'Opret profil' }).click()
  await page.getByLabel('E-mail').fill(email)
  await press(page, 'Send kode')
  await page.getByLabel('Kode').fill(await codeFor(email))
  await press(page, 'Fortsæt')
  await page.getByLabel('Adgangskode').fill('k7-Fjord-sejler')
  await press(page, 'Fortsæt')
  await page.getByLabel('Navn').fill(name)
  await page.getByLabel('Telefon').fill('12 34 56 78')
  await page.getByLabel('Jeg er 18 år eller ældre').check()
  await press(page, 'Opret profil')
  await press(page, 'Slå notifikationer til')
  await expect(page.getByText('Slået til på denne telefon', { exact: true })).toBeVisible()
  return { page, name }
}

test('people with an Android and an iPhone sign up, share a trip and hear about every change', async ({ browser, playwright }) => {
  test.slow()
  const chrome = await playwright.chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
  const [driversPhone, passengersPhone] = [makePhone(), makePhone()]
  /** The next minute at Cloudflare. Returns what each phone was told about this trip, and not about those of other tests. */
  async function nextMinute() {
    const [toDriver, toPassenger] = await runProgram(now, [driversPhone, passengersPhone])
    return {
      toDriver: toDriver!.find(({ title }) => title.includes(passenger.name)),
      toPassenger: toPassenger!.find(({ body }) => body.includes(driver.name)),
    }
  }
  const passenger = await newMember(browser, passengersPhone)
  const driver = await newMember(chrome, driversPhone)

  // The driver posts a trip, and the passenger hears about it.
  await driver.page.goto('/')
  await driver.page.getByRole('link', { name: 'Tilbyd tur' }).click()
  await driver.page.getByRole('button', { name: /^Dato/ }).click()
  await driver.page.getByRole('dialog').getByRole('button', { name: 'Tirsdag 3. marts' }).click()
  await driver.page.getByRole('combobox', { name: 'Time' }).selectOption('07')
  await driver.page.getByRole('combobox', { name: 'Minut' }).selectOption('30')
  await driver.page.getByRole('combobox', { name: /ssted$/ }).fill('Møllergade 12, 5700 Svendborg')
  await driver.page.getByRole('option', { name: 'Møllergade 12, 5700 Svendborg' }).click()
  await press(driver.page, 'Slå turen op')
  await expect(heading(driver.page, 'Mine ture')).toBeVisible()
  const posted = (await nextMinute()).toPassenger
  expect(posted?.title).toBe('Ny tur til Nyborg')

  // The passenger opens it and books a seat, and the driver hears about it.
  await passenger.page.goto(posted!.open)
  await expect(card(passenger.page, driver.name)).toBeFocused()
  await card(passenger.page, driver.name).getByRole('button', { name: 'Book plads' }).click()
  await passenger.page.getByRole('dialog').getByRole('button', { name: 'Book plads' }).click()
  await expect(passenger.page.getByRole('status')).toHaveText('Du har fået en plads.')
  await expect(card(passenger.page, driver.name)).toContainText('Møllergade 12')
  const booked = (await nextMinute()).toDriver
  expect(booked?.title).toContain('har booket')

  // The driver leaves later, and the passenger sees the new time.
  await driver.page.goto(booked!.open)
  await expect(card(driver.page, passenger.name)).toBeVisible()
  await card(driver.page, passenger.name).getByRole('link', { name: /^Ændr/ }).click()
  await driver.page.getByRole('combobox', { name: 'Minut' }).selectOption('45')
  await press(driver.page, 'Gem ændringer')
  await expect(heading(driver.page, 'Mine ture')).toBeVisible()
  const changed = (await nextMinute()).toPassenger
  expect(changed?.body).toContain('07.45')
  await passenger.page.goto(changed!.open)
  await expect(card(passenger.page, driver.name)).toContainText('07.45')

  // The car breaks down.
  await card(driver.page, passenger.name).getByRole('button', { name: /^Aflys turen/ }).click()
  await driver.page.getByLabel('Besked til passagererne (valgfri)').fill('Bilen er gået i stykker.')
  await driver.page.getByRole('dialog').getByRole('button', { name: 'Aflys turen' }).click()
  await expect(driver.page.getByRole('status')).toHaveText('Din tur er aflyst.')
  const cancelled = (await nextMinute()).toPassenger
  expect(cancelled?.body).toContain('Bilen er gået i stykker.')
  await passenger.page.goto(cancelled!.open)
  await expect(card(passenger.page, driver.name)).toContainText('Aflyst')
  await expect(card(passenger.page, driver.name)).toContainText('Bilen er gået i stykker.')

  // Nobody can book it any more.
  await tab(passenger.page, 'Find ture')
  await expect(passenger.page.getByRole('main')).toHaveAttribute('aria-busy', 'false')
  await expect(card(passenger.page, driver.name).getByRole('button', { name: 'Book plads' })).toHaveCount(0)
  await chrome.close()
  await passenger.page.context().close()
})
