import { expect, test, type Page } from '@playwright/test'
import { madeUpName } from '../made-up-people'
import { expectAccessible } from './accessibility'
import { addressSearch, postTrips, setClock, signIn, signInNewMember } from './people'

// A Monday, four weeks before summer time begins on 29 March.
const now = '2026-03-02T06:00:00+01:00'

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name })
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
const choose = (page: Page, direction: string) => page.getByRole('radio', { name: direction }).check()
const calendar = (page: Page) => page.getByRole('dialog', { name: 'Vælg dato' })
const card = (page: Page, text: string) => page.getByRole('article').filter({ hasText: text })
const place = (page: Page) => page.getByRole('combobox', { name: /ssted$/ })

async function pickDay(page: Page, day: string) {
  await calendar(page).getByRole('button', { name: day }).click()
  await expect(calendar(page)).toHaveCount(0)
}

async function chooseTime(page: Page, hour: string, minute: string) {
  await page.getByRole('combobox', { name: 'Time' }).selectOption(hour)
  await page.getByRole('combobox', { name: 'Minut' }).selectOption(minute)
}

async function pickAddress(page: Page, text: string, suggestion: string) {
  await place(page).fill(text)
  await page.getByRole('option', { name: suggestion }).click()
}

async function openOffer(page: Page) {
  await page.getByRole('link', { name: 'Tilbyd tur' }).click()
  await expect(heading(page, 'Tilbyd en tur')).toBeVisible()
}

async function saveProfileAddress(page: Page) {
  await page.getByRole('link', { name: 'Min profil' }).click()
  await page.getByRole('link', { name: 'Redigér' }).click()
  await page.getByLabel('Adresse (valgfri)').fill('Bergmannsvej 4')
  await page.getByRole('option', { name: 'Bergmannsvej 4A' }).click()
  await press(page, 'Gem')
  await expect(page.getByRole('status')).toHaveText('Din profil er gemt.')
  await page.getByRole('link', { name: 'Find ture' }).click()
}

test.beforeEach(async ({ page }) => {
  await setClock(page, now)
  await addressSearch(page)
})

test('a driver posts a trip, sees it under My trips, and another member finds it', async ({ page, browser }) => {
  const name = madeUpName()
  await signInNewMember(page, name)
  await openOffer(page)
  await expect(page.getByRole('radio', { name: 'Til Nyborg' })).toBeChecked()
  await expectAccessible(page)

  await page.getByRole('button', { name: /^Dato/ }).click()
  await expectAccessible(page)
  await pickDay(page, 'Tirsdag 3. marts')
  await expect(page.getByRole('button', { name: /^Dato/ })).toContainText('Tirsdag 3. marts (i morgen)')
  await chooseTime(page, '07', '30')
  await expect(page.getByText('Ankomst ca. 08.10 ved Nyborg Station.')).toBeVisible()
  await pickAddress(page, 'Møllergade 12, 5700 Svendborg', 'Møllergade 12, 5700 Svendborg')
  await press(page, 'Færre pladser')
  await expect(page.getByRole('status').filter({ hasText: /^2$/ })).toBeVisible()
  await press(page, 'Slå turen op')

  await expect(heading(page, 'Mine ture')).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('Din tur er slået op.')
  const mine = page.getByRole('article')
  await expect(mine).toContainText('Tirsdag 3. marts (i morgen)')
  await expect(mine.getByRole('listitem')).toHaveText(['07.30Møllergade 12, 5700 Svendborg', 'ca. 08.10Nyborg Station'])
  await expect(mine).toContainText('2 ledige pladser')
  await expect(mine.getByRole('link', { name: 'Vis Møllergade 12, 5700 Svendborg på Google Maps' })).toHaveAttribute(
    'href',
    'https://www.google.com/maps/search/?api=1&query=M%C3%B8llergade%2012%2C%205700%20Svendborg',
  )
  await expectAccessible(page)

  await page.getByRole('link', { name: 'Find ture' }).click()
  await card(page, name).getByRole('link', { name: 'Din tur' }).click()
  await expect(heading(page, 'Mine ture')).toBeVisible()

  // The number of seats is remembered.
  await openOffer(page)
  await expect(page.getByRole('status').filter({ hasText: /^2$/ })).toBeVisible()

  const other = await (await browser.newContext()).newPage()
  await setClock(other, now)
  await signInNewMember(other)
  const found = card(other, name)
  await expect(found.getByRole('listitem')).toHaveText(['07.30Møllergade, 5700 Svendborg', 'ca. 08.10Nyborg Station'])
  await expect(found).toContainText('2 ledige pladser')
  await expect(found.getByRole('link')).toHaveCount(0)
  await expectAccessible(other)
  await other.context().close()
})

test('what is missing is explained together', async ({ page }) => {
  await signInNewMember(page)
  await openOffer(page)

  await press(page, 'Slå turen op')

  await expect(page.getByRole('alert')).toHaveText(['Vælg en dato.', 'Vælg et tidspunkt.', 'Vælg en adresse på listen.'])
  await expect(page.getByRole('button', { name: /^Dato/ })).toBeFocused()
  await expectAccessible(page)

  // Each message goes away when its field is filled in, and the focus stays where it is.
  await page.getByRole('button', { name: /^Dato/ }).click()
  await pickDay(page, 'Tirsdag 3. marts')
  await expect(page.getByRole('alert')).toHaveText(['Vælg et tidspunkt.', 'Vælg en adresse på listen.'])
  await expect(page.getByRole('button', { name: /^Dato/ })).toBeFocused()
  await chooseTime(page, '07', '30')
  await expect(page.getByRole('alert')).toHaveText(['Vælg en adresse på listen.'])
  await pickAddress(page, 'Møllergade 12, 5700 Svendborg', 'Møllergade 12, 5700 Svendborg')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('a time that has passed or overlaps another trip is explained next to the time', async ({ page }) => {
  const name = madeUpName()
  await signInNewMember(page, name)
  await saveProfileAddress(page)
  const offer = async (hour: string, minute: string) => {
    await chooseTime(page, hour, minute)
    await press(page, 'Slå turen op')
  }
  await openOffer(page)
  await page.getByRole('button', { name: /^Dato/ }).click()
  await pickDay(page, 'Mandag 2. marts')

  await offer('05', '55')
  await expect(page.getByRole('alert')).toHaveText('Tidspunktet er passeret. Vælg et senere.')
  await expect(page.getByRole('combobox', { name: 'Time' })).toBeFocused()
  await offer('07', '30')
  await expect(heading(page, 'Mine ture')).toBeVisible()
  await openOffer(page)
  await page.getByRole('button', { name: /^Dato/ }).click()
  await pickDay(page, 'Mandag 2. marts')
  await offer('08', '05')
  await expect(page.getByRole('alert')).toContainText('Du har allerede en tur')
})

test.describe('the address', () => {
  test.beforeEach(async ({ page }) => {
    await signInNewMember(page)
    await saveProfileAddress(page)
  })

  test('comes from the profile, and can be another one for this trip', async ({ page }) => {
    await openOffer(page)
    await expect(place(page)).toHaveValue('Bergmannsvej 4A, Thurø, 5700 Svendborg')
    await expect(place(page)).toHaveAccessibleName('Opsamlingssted')
    await choose(page, 'Til Svendborg')
    await expect(place(page)).toHaveAccessibleName('Afsætningssted')
    await pickAddress(page, 'Møllergade 12, 5700 Svendborg', 'Møllergade 12, 5700 Svendborg')
    await page.getByRole('button', { name: /^Dato/ }).click()
    await pickDay(page, 'Mandag 2. marts')
    await chooseTime(page, '17', '05')
    await press(page, 'Slå turen op')

    await expect(page.getByRole('article').getByRole('listitem')).toHaveText([
      '17.05Nyborg Station',
      'ca. 17.45Møllergade 12, 5700 Svendborg',
    ])
  })

  test('from the profile can still be used when the search is unavailable', async ({ page }) => {
    await page.route('https://adressevaelger.dk/**', (route) => route.abort())
    await openOffer(page)
    await page.getByRole('button', { name: /^Dato/ }).click()
    await pickDay(page, 'Mandag 2. marts')
    await chooseTime(page, '07', '00')
    await place(page).fill('Møllergade')
    await expect(page.getByText('Vi kan ikke søge efter adresser lige nu. Prøv igen senere.')).toBeVisible()
    await expectAccessible(page)

    await press(page, 'Brug Bergmannsvej 4A, Thurø, 5700 Svendborg')
    await press(page, 'Slå turen op')

    await expect(page.getByRole('article')).toContainText('Bergmannsvej 4A, Thurø, 5700 Svendborg')
  })
})

test('the calendar and the lists fit on a very small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await postTrips(madeUpName(), now, [{ day: '2026-03-03', departure: '07:30' }])
  await signInNewMember(page)
  await expect(page.getByRole('article').first()).toBeVisible()
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(await overflow()).toBe(0)

  await openOffer(page)
  await expect(place(page)).toBeVisible()
  expect(await overflow()).toBe(0)
  await page.getByRole('button', { name: /^Dato/ }).click()
  expect(await calendar(page).evaluate((dialog) => dialog.scrollWidth - dialog.clientWidth)).toBe(0)
})

test('a town is never split in the middle of a word, on a very small phone or with large text', async ({ page }) => {
  const name = madeUpName()
  await postTrips(name, now, [{ day: '2026-03-04', departure: '06:45' }])
  await signInNewMember(page)
  const town = card(page, name).getByText('5700 Svendborg', { exact: true })
  const lines = () =>
    town.evaluate((element) => {
      const range = document.createRange()
      range.setStart(element.firstChild!, '5700 '.length)
      range.setEnd(element.firstChild!, '5700 Svendborg'.length)
      return range.getClientRects().length
    })

  await page.setViewportSize({ width: 320, height: 568 })
  expect(await lines()).toBe(1)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => (document.documentElement.style.fontSize = '150%'))
  expect(await lines()).toBe(1)
})

test('the calendar opens on this month, starts today and can be closed without choosing', async ({ page }) => {
  await signInNewMember(page)
  await openOffer(page)
  const date = page.getByRole('button', { name: /^Dato/ })
  await date.click()
  const day = (name: string) => calendar(page).getByRole('button', { name })

  await expect(calendar(page).getByText('Marts 2026')).toBeVisible()
  await expect(day('Søndag 1. marts')).toBeDisabled()
  await expect(day('Mandag 2. marts')).toBeEnabled()
  await expect(day('Forrige måned')).toBeDisabled()
  await day('Næste måned').click()
  await expect(calendar(page).getByText('April 2026')).toBeVisible()
  await expect(day('Torsdag 30. april')).toBeEnabled()
  await page.keyboard.press('Escape')

  await expect(calendar(page)).toHaveCount(0)
  await expect(date).toBeFocused()
  await expect(date).toContainText('Vælg dato')
})

test('Find trips shows one direction by day, soonest first, for all days or one', async ({ page }) => {
  const [name, homeward] = [madeUpName(), madeUpName()]
  await postTrips(name, now, [
    { day: '2026-03-04', departure: '06:10' },
    { day: '2026-03-03', departure: '07:30' },
  ])
  // A driver has only one trip a day in each direction. The name is the start of the other one, so both are found.
  await postTrips(`${name} Junior`, now, [{ day: '2026-03-03', departure: '16:00' }])
  await postTrips(homeward, now, [{ day: '2026-03-03', departure: '17:15', direction: 'from_nyborg' }])
  await signInNewMember(page)
  const day = (title: string) => page.getByRole('region', { name: title }).getByRole('article').filter({ hasText: name })

  await expect(card(page, name).getByText(/^\d\d\.\d\d$/)).toHaveText(['07.30', '16.00', '06.10'])
  await expect(day('Tirsdag 3. marts (i morgen)')).toHaveCount(2)
  await expect(day('Onsdag 4. marts')).toHaveCount(1)
  await expect(card(page, homeward)).toHaveCount(0)

  await press(page, 'Vælg dato')
  await expect(calendar(page).getByRole('button', { name: 'Onsdag 4. marts, der er ture' })).toBeVisible()
  await expectAccessible(page)
  await pickDay(page, 'Onsdag 4. marts')
  await expect(card(page, name)).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Onsdag 4. marts' })).toHaveAttribute('aria-pressed', 'true')
  await press(page, 'Alle dage')
  await expect(card(page, name)).toHaveCount(3)

  await choose(page, 'Til Svendborg')
  await expect(card(page, homeward).getByRole('listitem')).toHaveText([
    '17.15Nyborg Station',
    'ca. 17.55Møllergade, 5700 Svendborg',
  ])
  await expect(card(page, name)).toHaveCount(0)
})

test('My trips says which way each trip goes', async ({ page }) => {
  await setClock(page, now)
  const login = await postTrips(madeUpName(), now, [
    { day: '2026-03-03', departure: '07:30' },
    { day: '2026-03-03', departure: '17:15', direction: 'from_nyborg' },
  ])
  await page.goto('/log-ind')
  await signIn(page, login)
  await page.getByRole('link', { name: 'Mine ture' }).click()

  await expect(page.getByRole('article').getByRole('heading')).toHaveText([
    'Til Nyborg Tirsdag 3. marts (i morgen)',
    'Til Svendborg Tirsdag 3. marts (i morgen)',
  ])
  await expectAccessible(page)
})

test('Find trips says so when there are none', async ({ page }) => {
  await page.route('**/rest/v1/upcoming_trips*', (route) => route.fulfill({ json: [] }))
  await signInNewMember(page)

  await expect(page.getByRole('heading', { name: 'Ingen ture endnu' })).toBeVisible()
  await expectAccessible(page)
  await press(page, 'Vælg dato')
  await pickDay(page, 'Onsdag 4. marts')
  await expect(page.getByRole('heading', { name: 'Ingen ture den dag' })).toBeVisible()
  await page.getByRole('link', { name: 'Mine ture' }).click()
  await expect(page.getByText('Du har ikke tilbudt nogen ture.')).toBeVisible()
})

for (const { tab, view, arrived } of [
  { tab: 'Find ture', view: 'upcoming_trips', arrived: 'Vælg dato' },
  // The other list is already there.
  { tab: 'Mine ture', view: 'trips_i_drive', arrived: 'Du har ikke booket en plads.' },
]) {
  test(`${tab} shows that trips are on their way while they are being fetched`, async ({ page }) => {
    await signInNewMember(page)
    await page.getByRole('link', { name: 'Min profil' }).click()
    let answer = () => {}
    const slow = new Promise<void>((resolve) => (answer = resolve))
    await page.route(`**/rest/v1/${view}?**`, async (route) => {
      await slow
      await route.fallback()
    })
    await page.getByRole('link', { name: tab }).click()

    await expect(page.getByText(arrived)).toBeVisible()
    await expect(page.getByTestId('loading-trips')).toBeVisible()
    await expect(page.getByRole('main')).toHaveAttribute('aria-busy', 'true')
    await expectAccessible(page)

    answer()
    await expect(page.getByTestId('loading-trips')).toHaveCount(0)
    await expect(page.getByRole('main')).toHaveAttribute('aria-busy', 'false')
  })
}

test('trips that can’t be fetched are explained, and the member can try again', async ({ page }) => {
  await signInNewMember(page)
  await openOffer(page)
  await expect(place(page)).toBeVisible()
  let isOffline = true
  await page.route('**/rest/v1/**', (route) => (isOffline ? route.abort() : route.fallback()))
  await page.getByRole('button', { name: 'Tilbage' }).click()
  await expect(heading(page, 'Find ture')).toBeVisible()

  await expect(page.getByRole('alert')).toContainText('Vi kan ikke få forbindelse')
  await expect(page.getByText('Ingen ture')).toHaveCount(0)

  isOffline = false
  await press(page, 'Prøv igen')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('a list that has been open for a while is fetched again when the member returns to the app', async ({ page }) => {
  const name = madeUpName()
  await signInNewMember(page)
  await expect(page.getByRole('main')).toHaveAttribute('aria-busy', 'false')
  await postTrips(name, now, [{ day: '2026-03-05', departure: '07:00' }])

  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))

  await expect(card(page, name)).toBeVisible()
})

// The phone is set to another time zone, because the times must be Danish anyway.
test.describe('on a phone abroad, in the night when summer time begins', () => {
  test.use({ timezoneId: 'America/New_York' })

  test('the arrival is right before posting and afterwards, and a skipped time is refused', async ({ page }) => {
    await setClock(page, '2026-03-28T22:00:00+01:00')
    const name = madeUpName()
    await signInNewMember(page, name)
    await saveProfileAddress(page)
    await openOffer(page)
    await page.getByRole('button', { name: /^Dato/ }).click()
    await pickDay(page, 'Søndag 29. marts')

    await chooseTime(page, '02', '30')
    await expect(page.getByText('Ankomst ca.')).toHaveCount(0)
    await press(page, 'Slå turen op')
    await expect(page.getByRole('alert')).toContainText('findes ikke den nat')
    await chooseTime(page, '01', '30')
    await expect(page.getByText('Ankomst ca. 03.10')).toBeVisible()
    await press(page, 'Slå turen op')

    const mine = page.getByRole('article')
    await expect(mine).toContainText('Søndag 29. marts (i morgen)')
    await expect(mine.getByRole('listitem')).toContainText(['01.30', 'ca. 03.10'])
  })
})
