import { devices, expect, test, type Page } from '@playwright/test'
import { madeUpName } from '../made-up-people'
import { expectAccessible } from './accessibility'
import { bookTrip, cancelTrip, isConnected, messagesFail, phoneThatAnswers, postTrips, setClock, signIn, signInNewMember, tripBy } from './people'

/** The parts of the background program's world that these tests use. TypeScript only knows the one of a page. */
interface Background {
  registration: ServiceWorkerRegistration
}
declare const PushEvent: new (type: 'push', init: { data: string }) => Event
declare const NotificationEvent: new (type: 'notificationclick', init: { notification: Notification }) => Event

const now = '2026-03-02T06:00:00+01:00'

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name })
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
const alerts = (page: Page) => page.getByRole('switch', { name: 'Besked om nye ture' })
const card = (page: Page, text: string) => page.getByRole('article').filter({ hasText: text })

test('a member turns notifications on in My profile, and they stay on until they sign out', async ({ page }) => {
  const phone = await phoneThatAnswers(page, 'granted')
  await signInNewMember(page)
  await page.getByRole('link', { name: 'Min profil' }).click()
  await expect(page.getByText('Ikke slået til på denne telefon')).toBeVisible()
  // The choice of alerts is on from the start, which could look as if everything is ready.
  const notYet = page.getByText('Kommer først, når notifikationer er slået til på telefonen.')
  await expect(notYet).toBeVisible()
  await expectAccessible(page)

  await press(page, 'Slå notifikationer til')

  await expect(page.getByText('Slået til på denne telefon', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Slå notifikationer til' })).toHaveCount(0)
  await expect(notYet).toHaveCount(0)
  expect(await isConnected(phone)).toBe(true)
  await expectAccessible(page)
  await page.reload()
  await expect(page.getByText('Slået til på denne telefon', { exact: true })).toBeVisible()

  await press(page, 'Log ud')
  await expect(heading(page, 'Kør sammen til toget')).toBeVisible()
  await expect.poll(() => page.evaluate(() => localStorage.getItem('made-up-connection'))).toBeNull()
})

test('a member is told when notifications are on but do not arrive', async ({ page }) => {
  const phone = await phoneThatAnswers(page, 'granted')
  await signInNewMember(page)
  await page.goto('/notifikationer')
  await press(page, 'Slå notifikationer til')
  await expect(page.getByText('Slået til på denne telefon', { exact: true })).toBeVisible()

  await messagesFail(phone)
  await page.getByRole('button', { name: 'Tilbage' }).click()

  await expect(page.getByText('Beskeder når ikke frem til denne telefon')).toBeVisible()
  await expect(page.getByText('Du kan overse en aflysning')).toBeVisible()
  await expect(page.getByText('Slået til på denne telefon', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Slå notifikationer til' })).toHaveCount(0)
  await expectAccessible(page)
})

test('a member who says no is told how to change it', async ({ page }) => {
  const phone = await phoneThatAnswers(page, 'denied')
  await signInNewMember(page)
  await page.getByRole('link', { name: 'Min profil' }).click()

  await press(page, 'Slå notifikationer til')

  await expect(page.getByText('Blokeret på denne telefon')).toBeVisible()
  await expect(page.getByText('Åbn telefonens indstillinger')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Slå notifikationer til' })).toHaveCount(0)
  expect(await isConnected(phone)).toBe(false)
  await expectAccessible(page)
})

test('new-trip alerts are turned off and on in My profile, and a failed change is not shown as saved', async ({ page }) => {
  await phoneThatAnswers(page, 'granted')
  await signInNewMember(page)
  await page.getByRole('link', { name: 'Min profil' }).click()
  await expect(alerts(page)).toBeChecked()
  await expect(page.getByText('Gælder ikke besked om dine egne ture.')).toBeVisible()

  const saved = page.waitForResponse('**/rpc/set_new_trip_alerts')
  await alerts(page).uncheck()
  await saved
  await page.reload()
  await expect(alerts(page)).not.toBeChecked()

  await page.route('**/rpc/set_new_trip_alerts', (route) => route.abort())
  await alerts(page).click()
  await expect(page.getByRole('alert')).toContainText('Vi kan ikke få forbindelse')
  await expect(alerts(page)).not.toBeChecked()
})

test('the guide has steps for iPhone and Android, and opens on the right one', async ({ page, browserName }) => {
  await signInNewMember(page)
  await page.getByRole('link', { name: 'Min profil' }).click()
  await page.getByRole('link', { name: 'Guide til iPhone og Android' }).click()

  await expect(heading(page, 'Få besked på telefonen')).toBeFocused()
  await expect(page.getByRole('radio', { name: browserName === 'webkit' ? 'iPhone' : 'Android' })).toBeChecked()
  await page.getByRole('radio', { name: 'Android' }).check()
  await expect(page.getByText('Vælg Installer og opret genvej')).toBeVisible()
  await page.getByRole('radio', { name: 'iPhone' }).check()
  await expect(page.getByText('vælg Føj til hjemmeskærm')).toBeVisible()
  await expectAccessible(page)

  await press(page, 'Tilbage')
  await expect(heading(page, 'Min profil')).toBeVisible()
})

test.describe('on an iPhone', () => {
  test.use({ userAgent: devices['iPhone 15'].userAgent })

  test('in the browser, the member is told to put the app on the home screen first', async ({ page }) => {
    await page.addInitScript(() => {
      Reflect.deleteProperty(window, 'PushManager')
    })
    await signInNewMember(page)
    await page.goto('/notifikationer')

    await expect(page.getByText('Virker ikke i browseren på iPhone')).toBeVisible()
    await expect(page.getByRole('radio', { name: 'iPhone' })).toBeChecked()
    await expect(page.getByRole('button', { name: 'Slå notifikationer til' })).toHaveCount(0)
    await expectAccessible(page)
  })

  test.describe('from the home screen', () => {
    const reminder = (page: Page) => page.getByRole('region', { name: 'Husk notifikationer' })
    /** Not 1, because the browser may place it a fraction of a pixel off, depending on how long the list of trips is. */
    const whole = { ratio: 0.99 }
    const tab = (page: Page, name: string) => page.getByRole('navigation').getByRole('link', { name })

    /** The app on the home screen starts without permission, whatever the member chose in the browser. */
    async function openFromHomeScreen(page: Page, answer: NotificationPermission) {
      await phoneThatAnswers(page, answer)
      await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }))
      return signInNewMember(page)
    }

    test('a reminder stays in view while the member looks for trips', async ({ page }) => {
      await setClock(page, now)
      const name = madeUpName()
      await postTrips(
        name,
        now,
        ['07:00', '09:00', '11:00', '13:00', '15:00'].map((departure) => ({ day: '2026-03-03', departure })),
      )
      await page.setViewportSize({ width: 320, height: 568 })
      await openFromHomeScreen(page, 'granted')

      await expect(reminder(page)).toContainText('Du får ikke besked om ture.')
      await expect(reminder(page)).toBeInViewport(whole)
      await expectAccessible(page)
      await card(page, name).last().scrollIntoViewIfNeeded()
      await expect(reminder(page)).toBeInViewport(whole)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)

      // Also with large text, it leaves most of the screen to the trips.
      await page.evaluate(() => (document.documentElement.style.fontSize = '150%'))
      const { height } = (await reminder(page).boundingBox())!
      expect(height).toBeLessThan(568 / 4)
      await expect(page.getByRole('navigation')).toBeInViewport(whole)
      await page.evaluate(() => (document.documentElement.style.fontSize = ''))

      // It isn't in the way.
      await card(page, name).last().getByRole('button', { name: 'Book plads' }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Fortryd' }).click()

      await tab(page, 'Mine ture').click()
      await expect(reminder(page)).toBeInViewport(whole)
      // The profile has the whole explanation and the same button.
      await tab(page, 'Min profil').click()
      await expect(page.getByText('Ikke slået til på denne telefon')).toBeVisible()
      await expect(reminder(page)).toHaveCount(0)
      await page.goto('/')
      await expect(reminder(page)).toBeVisible()
    })

    test('one tap in the reminder turns notifications on, and it is gone', async ({ page }) => {
      await openFromHomeScreen(page, 'granted')

      await reminder(page).getByRole('button', { name: 'Slå til' }).click()

      await expect(page.getByText('Slået til på denne telefon', { exact: true })).toBeVisible()
      const asked = page.waitForResponse('**/rpc/connect_phone')
      await press(page, 'Tilbage')
      await expect(heading(page, 'Find ture')).toBeVisible()
      await asked
      await expect(reminder(page)).toHaveCount(0)
    })

    test('the reminder leads to help when the phone blocks notifications', async ({ page }) => {
      await openFromHomeScreen(page, 'denied')
      await reminder(page).getByRole('button', { name: 'Slå til' }).click()
      await expect(page.getByText('Blokeret på denne telefon')).toBeVisible()
      await press(page, 'Tilbage')

      await reminder(page).getByRole('button', { name: 'Se hvordan' }).click()

      await expect(page.getByText('Åbn telefonens indstillinger')).toBeVisible()
    })

    test('the reminder stays away once closed, until someone signs in again', async ({ page }) => {
      const login = await openFromHomeScreen(page, 'granted')

      await reminder(page).getByRole('button', { name: 'Luk påmindelsen' }).click()

      await expect(reminder(page)).toHaveCount(0)
      await expect(page.getByRole('navigation')).toBeFocused()
      const asked = page.waitForResponse('**/rest/v1/my_notifications*')
      await page.reload()
      await asked
      await expect(page.getByRole('main')).toHaveAttribute('aria-busy', 'false')
      await expect(reminder(page)).toHaveCount(0)

      await tab(page, 'Min profil').click()
      await press(page, 'Log ud')
      await page.getByRole('link', { name: 'Log ind' }).click()
      await signIn(page, login)
      await expect(reminder(page)).toBeVisible()
    })
  })

  test('in the browser there is no reminder, because they may have chosen to do without', async ({ page }) => {
    await phoneThatAnswers(page, 'granted')
    const asked = page.waitForResponse('**/rest/v1/my_notifications*')
    await signInNewMember(page)
    await asked
    await expect(page.getByRole('main')).toHaveAttribute('aria-busy', 'false')
    await expect(page.getByRole('region', { name: 'Husk notifikationer' })).toHaveCount(0)
  })
})

test('an empty Find trips offers new-trip alerts', async ({ page }) => {
  await page.route('**/rest/v1/upcoming_trips*', (route) => route.fulfill({ json: [] }))
  await phoneThatAnswers(page, 'granted')
  await signInNewMember(page)
  await expect(page.getByRole('heading', { name: 'Ingen ture endnu' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Få besked om nye ture' })).toBeVisible()
  await expectAccessible(page)

  await press(page, 'Få besked om nye ture')
  await press(page, 'Slå notifikationer til')
  await expect(page.getByText('Slået til på denne telefon', { exact: true })).toBeVisible()
  const saved = page.waitForResponse('**/rpc/set_new_trip_alerts')
  await alerts(page).uncheck()
  await saved
  await page.goto('/')

  // This phone is ready now, so one tap is enough.
  await press(page, 'Få besked om nye ture')
  await expect(page.getByText('Du får besked, når nogen slår en ny tur op.')).toBeVisible()
})

test.describe('a notification', () => {
  test.beforeEach(({ page }) => setClock(page, now))

  /** Hands a message to the app's background program, as the phone does when one arrives. */
  async function receive(page: Page, message: object) {
    const worker = page.context().serviceWorkers()[0] ?? (await page.context().waitForEvent('serviceworker'))
    await worker.evaluate(async (data) => {
      const { registration } = self as unknown as Background
      if (!registration.active) await new Promise((resolve) => self.addEventListener('activate', resolve))
      self.dispatchEvent(new PushEvent('push', { data }))
    }, JSON.stringify(message))
    return worker
  }

  test('is shown, and a tap opens the trip’s card in the app', async ({ page, context, browserName }) => {
    test.skip(browserName === 'webkit', 'The background program is only tested in Chromium, see playwright.config.ts')
    await context.grantPermissions(['notifications'])
    const name = madeUpName()
    await phoneThatAnswers(page, 'granted')
    await signInNewMember(page)
    await page.getByRole('link', { name: 'Min profil' }).click()
    await press(page, 'Slå notifikationer til')
    await expect(page.getByText('Slået til på denne telefon', { exact: true })).toBeVisible()
    // Posted after the app was opened, and in the direction that isn't shown first.
    await postTrips(name, now, [{ day: '2026-03-03', departure: '17:15', direction: 'from_nyborg' }])
    const open = `/find-ture?tur=${await tripBy(name)}`

    const worker = await receive(page, { title: 'Ny tur til Svendborg', body: 'Tirsdag 3. marts', open, tag: 'message-1' })
    const shown = () =>
      worker.evaluate(async () => {
        const list = await (self as unknown as Background).registration.getNotifications()
        return list.map(({ title, body }) => ({ title, body }))
      })
    await expect.poll(shown).toEqual([{ title: 'Ny tur til Svendborg', body: 'Tirsdag 3. marts' }])
    await worker.evaluate(async () => {
      const [notification] = await (self as unknown as Background).registration.getNotifications()
      self.dispatchEvent(new NotificationEvent('notificationclick', { notification: notification! }))
    })

    await expect(heading(page, 'Find ture')).toBeVisible()
    await expect(page.getByRole('radio', { name: 'Til Svendborg' })).toBeChecked()
    await expect(card(page, name)).toBeFocused()
    await expect(card(page, name)).toBeInViewport()
    await expectAccessible(page)
    // The member can look at the other direction afterwards.
    await page.getByRole('radio', { name: 'Til Nyborg' }).check()
    await expect(card(page, name)).toHaveCount(0)
  })

  test('opens the trip when the app was closed, and says so if the trip is gone', async ({ page }) => {
    const name = madeUpName()
    await postTrips(name, now, [{ day: '2026-03-03', departure: '17:15', direction: 'from_nyborg' }])
    await signInNewMember(page)

    await page.goto(`/find-ture?tur=${await tripBy(name)}`)
    await expect(card(page, name)).toBeFocused()

    await page.goto('/find-ture?tur=00000000-0000-4000-8000-000000000000')
    await expect(page.getByText('Turen er ikke på listen længere.')).toBeVisible()
    await expectAccessible(page)
  })
})

test('a tapped trip is not called gone when the list could not be fetched', async ({ page }) => {
  await signInNewMember(page)
  await expect(page.getByRole('main')).toHaveAttribute('aria-busy', 'false')
  await page.route('**/rest/v1/**', (route) => route.abort())

  // What the background program tells the app when a notification is tapped.
  await page.evaluate(() =>
    navigator.serviceWorker.dispatchEvent(
      new MessageEvent('message', { data: { open: '/find-ture?tur=00000000-0000-4000-8000-000000000000' } }),
    ),
  )

  await expect(page.getByRole('alert')).toContainText('Vi kan ikke få forbindelse')
  await expect(page.getByText('Turen er ikke på listen længere.')).toHaveCount(0)
  await page.unroute('**/rest/v1/**')
  await press(page, 'Prøv igen')
  await expect(page.getByText('Turen er ikke på listen længere.')).toBeVisible()
})

test('a tapped notification about a member’s own trip shows how it is now, also when My trips was already open', async ({ page }) => {
  await setClock(page, now)
  const name = madeUpName()
  const driver = await postTrips(name, now, [{ day: '2026-03-03', departure: '07:30' }])
  const passenger = await bookTrip(name, now)
  await page.goto('/log-ind')
  await signIn(page, passenger)
  await page.getByRole('link', { name: 'Mine ture' }).click()
  await expect(card(page, name)).toBeVisible()
  await cancelTrip(driver, now)
  await expect(card(page, name)).not.toContainText('Aflyst')

  // What the background program tells the app when a notification is tapped.
  await page.evaluate(() =>
    navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { open: '/mine-ture' } })),
  )

  await expect(card(page, name)).toContainText('Aflyst')
})

test('the app can be put on the home screen', async ({ page, request }) => {
  await page.goto('/')
  const address = await page.locator('link[rel="manifest"]').getAttribute('href')
  const manifest = await (await request.get(address!)).json()

  expect(manifest).toMatchObject({ name: 'Svendborgturen', display: 'standalone', start_url: '/' })
  const icons = manifest.icons.map(({ src }: { src: string }) => src)
  // An iPhone ignores the list and looks here.
  icons.push(await page.locator('link[rel="apple-touch-icon"]').getAttribute('href'))
  for (const src of [...icons, '/badge.png']) {
    expect((await request.get(src)).headers()['content-type']).toBe('image/png')
  }
})
